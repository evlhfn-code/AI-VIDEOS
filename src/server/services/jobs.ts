import "server-only";
import { JOB_DEFINITIONS, parseJobPayload, type JobPayload, type JobType } from "@/pipeline/jobs";
import type { Database, Json } from "@/shared/database.types";
import { getServiceClient } from "../supabase/service";
import type { AppSupabaseClient } from "../supabase/server";

export type JobRow = Database["public"]["Tables"]["jobs"]["Row"];

/**
 * Jobs are server-managed: users can read their jobs, but only trusted server code creates,
 * cancels or retries them. Every function here takes the authenticated user's id (from
 * `requireUser()`) and the database refuses to act on jobs that belong to anyone else.
 */

export interface EnqueueOptions {
  idempotencyKey?: string;
  projectId?: string | null;
  episodeId?: string | null;
  stageId?: string | null;
  priority?: number;
}

/**
 * Enqueue a job for a user. The payload is validated against the job type's schema; a repeated
 * idempotency key returns the existing job instead of creating a duplicate.
 */
export async function enqueueJob<T extends JobType>(
  ownerId: string,
  type: T,
  payload: JobPayload<T>,
  opts: EnqueueOptions = {},
): Promise<JobRow> {
  const definition = JOB_DEFINITIONS[type];
  if (definition.paid) {
    // Paid job types are enqueued only by the cost-approval flow (Milestone 4).
    throw new Error(`Job type ${type} spends credits and must go through a cost approval.`);
  }
  const valid = parseJobPayload(type, payload);
  const { data, error } = await getServiceClient().rpc("enqueue_job", {
    p_owner_id: ownerId,
    p_type: type as string,
    p_payload: valid as Json,
    p_idempotency_key: opts.idempotencyKey,
    p_project_id: opts.projectId ?? undefined,
    p_episode_id: opts.episodeId ?? undefined,
    p_stage_id: opts.stageId ?? undefined,
    p_priority: opts.priority ?? 0,
    p_max_attempts: definition.maxAttempts,
  });
  if (error || !data) throw new Error(`Could not enqueue ${type}: ${error?.message ?? "no job returned"}`);
  return data;
}

export async function cancelJob(ownerId: string, jobId: string): Promise<void> {
  const { error } = await getServiceClient().rpc("cancel_job", { p_job_id: jobId, p_owner_id: ownerId });
  if (error) throw new Error(error.message);
}

/** Retry a failed or cancelled job. Paid job types need a fresh cost approval instead. */
export async function retryJob(ownerId: string, jobId: string): Promise<void> {
  const service = getServiceClient();
  const { data: job, error: readError } = await service
    .from("jobs")
    .select("type")
    .eq("id", jobId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!job) throw new Error("Job not found.");
  const definition = (JOB_DEFINITIONS as Record<string, { paid: boolean }>)[job.type];
  if (definition?.paid) throw new Error("Retrying this job spends credits; request a new cost approval.");

  const { error } = await service.rpc("retry_job", { p_job_id: jobId, p_owner_id: ownerId });
  if (error) throw new Error(error.message);
}

/** Reads go through the user-bound client, so RLS limits them to the user's own jobs. */
export async function listJobs(
  supabase: AppSupabaseClient,
  filter: { statuses?: JobRow["status"][]; limit?: number } = {},
): Promise<JobRow[]> {
  let query = supabase.from("jobs").select("*").order("created_at", { ascending: false }).limit(filter.limit ?? 100);
  if (filter.statuses?.length) query = query.in("status", filter.statuses);
  const { data, error } = await query;
  if (error) throw new Error(`Could not load jobs: ${error.message}`);
  return data;
}

/** How many of the user's jobs of this type are queued or running (RLS scopes the count). */
export async function countActiveJobs(supabase: AppSupabaseClient, type: JobType): Promise<number> {
  const { count, error } = await supabase
    .from("jobs")
    .select("id", { count: "exact", head: true })
    .eq("type", type)
    .in("status", ["queued", "processing"]);
  if (error) throw new Error(`Could not check running jobs: ${error.message}`);
  return count ?? 0;
}

/** The job behind a piece of work, found by its idempotency key (e.g. an asset's analysis). */
export async function getJobByKey(supabase: AppSupabaseClient, idempotencyKey: string): Promise<JobRow | null> {
  const { data, error } = await supabase.from("jobs").select("*").eq("idempotency_key", idempotencyKey).maybeSingle();
  if (error) throw new Error(`Could not load job: ${error.message}`);
  return data;
}
