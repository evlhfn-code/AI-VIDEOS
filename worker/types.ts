import type { Logger } from "pino";
import type { JobPayload, JobType } from "@/pipeline/jobs";
import type { AdminSupabaseClient } from "@/server/supabase/admin";
import type { Database, Json } from "@/shared/database.types";

export type JobRow = Database["public"]["Tables"]["jobs"]["Row"];

export interface WorkerConfig {
  /** Unique per process; recorded on claimed jobs and used as part of the fencing check. */
  workerId: string;
  concurrency: number;
  /** How long a claim lasts without a heartbeat before another worker may take the job over. */
  leaseSeconds: number;
  heartbeatMs: number;
  /** Idle wait between polls when no job is runnable. */
  pollMs: number;
  /** How often to recover jobs whose worker died (expired leases). */
  staleSweepMs: number;
  ffprobePath: string;
}

export interface JobContext<T extends JobType> {
  job: JobRow;
  payload: JobPayload<T>;
  /** Service-role client. Bypasses RLS: scope every query to `job.owner_id`'s records. */
  admin: AdminSupabaseClient;
  /** Aborted when the job is cancelled, its lease is lost, or the worker shuts down. */
  signal: AbortSignal;
  logger: Logger;
  config: WorkerConfig;
  /** Report progress (0–100) with a short message. Also extends the lease. */
  report(progress: number, message?: string): Promise<void>;
}

/**
 * A job handler. `run` must be idempotent: a job can run more than once (a retry after a crash,
 * or a lease that expired mid-run), so running it twice must leave the same result as once.
 */
export interface JobHandler<T extends JobType> {
  run(ctx: JobContext<T>): Promise<Json | void>;
  /** Called once the job has failed for good (non-retryable, or out of attempts). */
  onFailed?(ctx: JobContext<T>, error: Error): Promise<void>;
}

export type HandlerRegistry = { [T in JobType]: JobHandler<T> };
