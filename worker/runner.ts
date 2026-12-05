import type { Logger } from "pino";
import { z } from "zod";
import { JOB_DEFINITIONS, isJobType, type JobType } from "@/pipeline/jobs";
import type { AdminSupabaseClient } from "@/server/supabase/admin";
import type { Json } from "@/shared/database.types";
import { NonRetryableError, ShutdownError, toError } from "./errors";
import type { HandlerRegistry, JobContext, JobHandler, JobRow, WorkerConfig } from "./types";

export interface RunnerDeps {
  admin: AdminSupabaseClient;
  logger: Logger;
  config: WorkerConfig;
  handlers: HandlerRegistry;
}

interface RunningJob {
  job: JobRow;
  controller: AbortController;
  done: Promise<void>;
}

/**
 * Claims jobs from the Postgres queue and runs them. Every database write about a job carries
 * this worker's id and the attempt number as a fencing token, so an attempt that lost its lease
 * (cancelled, or presumed dead and reclaimed) can never overwrite the outcome of a newer one.
 */
export class Runner {
  private readonly running = new Map<string, RunningJob>();
  private stopping = false;
  private wakeUp: (() => void) | null = null;
  private lastSweep = Number.NEGATIVE_INFINITY;

  constructor(private readonly deps: RunnerDeps) {}

  get activeJobs(): number {
    return this.running.size;
  }

  /** Polls for work until stop() is called. Queue errors are logged and retried with backoff. */
  async run(): Promise<void> {
    const { config, logger } = this.deps;
    let failures = 0;
    while (!this.stopping) {
      try {
        await this.sweepStaleLeases();
        const claimed = await this.claimAndStart();
        failures = 0;
        if (claimed === 0 || this.running.size >= config.concurrency) await this.sleep(config.pollMs);
      } catch (error) {
        failures += 1;
        const retryInMs = Math.min(config.pollMs * 2 ** failures, 30_000);
        logger.error({ err: toError(error), retryInMs }, "could not poll the job queue");
        await this.sleep(retryInMs);
      }
    }
  }

  /** Claims and runs jobs until none is runnable right now. For one-off runs. */
  async drain(): Promise<void> {
    for (;;) {
      await this.claimAndStart();
      if (this.running.size === 0) return;
      await this.waitForIdle();
    }
  }

  /** Resolves once every job started so far has finished, without claiming more. */
  async waitForIdle(): Promise<void> {
    while (this.running.size > 0) await Promise.allSettled([...this.running.values()].map((r) => r.done));
  }

  /**
   * Stops claiming, then waits up to `graceMs` for running jobs. Jobs still running after that
   * are aborted; each records a retryable failure, so another worker picks it up after backoff
   * instead of waiting for its lease to expire.
   */
  async stop(graceMs: number): Promise<void> {
    this.stopping = true;
    this.wake();
    if (this.running.size === 0) return;
    const { logger } = this.deps;
    logger.info({ jobs: this.running.size }, "waiting for running jobs to finish");
    const finished = Promise.allSettled([...this.running.values()].map((r) => r.done));
    const timedOut = await Promise.race([finished.then(() => false), delay(graceMs).then(() => true)]);
    if (!timedOut) return;
    logger.warn({ jobs: this.running.size }, "aborting jobs that did not finish in time");
    for (const r of this.running.values()) r.controller.abort(new ShutdownError());
    await Promise.race([finished, delay(5_000)]);
  }

  /** Claims up to the free capacity and starts those jobs. Returns how many were claimed. */
  async claimAndStart(): Promise<number> {
    const { admin, config, handlers } = this.deps;
    const free = config.concurrency - this.running.size;
    if (free <= 0 || this.stopping) return 0;
    const { data, error } = await admin.rpc("claim_jobs", {
      p_worker: config.workerId,
      p_types: Object.keys(handlers),
      p_limit: free,
      p_lease_seconds: config.leaseSeconds,
    });
    if (error) throw new Error(`Could not claim jobs: ${error.message}`);
    for (const job of data) {
      const controller = new AbortController();
      const done = this.execute(job, controller).finally(() => {
        this.running.delete(job.id);
        this.wake();
      });
      this.running.set(job.id, { job, controller, done });
    }
    return data.length;
  }

  private async sweepStaleLeases(): Promise<void> {
    if (Date.now() - this.lastSweep < this.deps.config.staleSweepMs) return;
    this.lastSweep = Date.now();
    const { data, error } = await this.deps.admin.rpc("requeue_stale_jobs");
    if (error) throw new Error(`Could not recover stale jobs: ${error.message}`);
    if (data > 0) this.deps.logger.warn({ count: data }, "recovered jobs whose worker stopped responding");
  }

  private async execute(job: JobRow, controller: AbortController): Promise<void> {
    const { admin, config } = this.deps;
    const logger = this.deps.logger.child({ jobId: job.id, jobType: job.type, attempt: job.attempts });
    const startedAt = performance.now();
    // Set once this attempt no longer holds the job (cancelled, or its lease expired and another
    // worker took over). From then on nothing this attempt does may reach the database.
    let lost = false;

    const heartbeat = async (progress?: number, message?: string): Promise<void> => {
      if (lost) return;
      const { data, error } = await admin.rpc("heartbeat_job", {
        p_job_id: job.id,
        p_worker: config.workerId,
        p_attempt: job.attempts,
        p_progress: progress,
        p_message: message,
        p_lease_seconds: config.leaseSeconds,
      });
      if (error) {
        // Transient: the lease still has time left. A run of failures lets it lapse, and then the
        // fencing check makes this attempt's writes no-ops.
        logger.warn({ err: toError(error) }, "heartbeat failed");
        return;
      }
      if (!data && !lost) {
        lost = true;
        logger.info("job was cancelled or taken over by another worker; stopping");
        controller.abort(new Error("The job was cancelled or taken over by another worker."));
      }
    };
    const timer = setInterval(() => void heartbeat(), config.heartbeatMs);

    let ctx: JobContext<JobType> | null = null;
    let handler: JobHandler<JobType> | null = null;
    try {
      if (!isJobType(job.type)) throw new NonRetryableError(`This worker has no handler for "${job.type}" jobs.`);
      const parsed = JOB_DEFINITIONS[job.type].payload.safeParse(job.payload);
      if (!parsed.success) throw new NonRetryableError(`Invalid job payload: ${z.prettifyError(parsed.error)}`);
      // The registry's mapped type pairs each job type with its handler; erase the pairing here.
      handler = this.deps.handlers[job.type] as unknown as JobHandler<JobType>;
      ctx = {
        job,
        payload: parsed.data,
        admin,
        signal: controller.signal,
        logger,
        config,
        report: (progress, message) => heartbeat(Math.max(0, Math.min(100, Math.round(progress))), message),
      };

      logger.info("job started");
      const result = await handler.run(ctx);
      if (lost) return;
      const { data: completed, error } = await admin.rpc("complete_job", {
        p_job_id: job.id,
        p_worker: config.workerId,
        p_attempt: job.attempts,
        p_result: (result ?? null) as Json,
      });
      if (error) {
        logger.error({ err: toError(error) }, "could not record completion; the job runs again once its lease expires");
      } else if (!completed) {
        logger.warn("job was cancelled or taken over before it finished; result discarded");
      } else {
        logger.info({ ms: Math.round(performance.now() - startedAt) }, "job completed");
      }
    } catch (thrown) {
      if (lost) return;
      // An abort surfaces as a generic AbortError; report why the job was stopped instead.
      const reason: unknown = controller.signal.aborted ? controller.signal.reason : undefined;
      const error = reason instanceof Error ? reason : toError(thrown);
      const retryable = !(error instanceof NonRetryableError);
      const { data: status, error: rpcError } = await admin.rpc("fail_job", {
        p_job_id: job.id,
        p_worker: config.workerId,
        p_attempt: job.attempts,
        p_error: error.message,
        p_retryable: retryable,
      });
      if (rpcError) {
        logger.error({ err: toError(rpcError), failure: error.message }, "could not record the failure");
      } else if (status === "queued") {
        logger.warn({ err: error }, "job failed; it will be retried after a backoff");
      } else if (status === "failed") {
        logger.error({ err: error }, "job failed");
        if (ctx && handler?.onFailed) {
          await handler.onFailed(ctx, error).catch((cleanupError: unknown) =>
            logger.error({ err: toError(cleanupError) }, "failure cleanup did not complete"),
          );
        }
      } else {
        logger.info("job was cancelled or taken over before its failure was recorded");
      }
    } finally {
      clearInterval(timer);
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise<void>((resolve) => {
      const timer = setTimeout(() => this.wake(), ms);
      this.wakeUp = () => {
        clearTimeout(timer);
        this.wakeUp = null;
        resolve();
      };
    });
  }

  private wake(): void {
    this.wakeUp?.();
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
