# 0002: Postgres-backed job queue

- **Status:** accepted
- **Date:** 2026-12-05
- **Milestone:** 1

## Context

Every slow or paid operation (LLM calls, image and video generation, voice, rendering and media
analysis) must run outside the request. The brief requires:

- persistence, progress tracking and generation history;
- retries with exponential backoff, failure recovery and cancellation;
- duplicate-job prevention and idempotency;
- resumable production that survives browser refreshes, application restarts and temporary
  provider failures.

Users need to see their jobs, and only their own. The workload is small in count but long in
duration: a few dozen jobs per episode, each taking seconds to minutes.

## Decision

Use an own `jobs` table in the existing Supabase Postgres, operated through SQL functions, and a
separate worker process that polls it.

- **Claiming:** `claim_jobs()` selects runnable jobs `FOR UPDATE SKIP LOCKED`, so any number of
  workers can poll at once without taking the same job twice.
- **Leases and heartbeats:** a claim holds a lease, which the worker extends with
  `heartbeat_job()`. If a worker dies, `requeue_stale_jobs()` recovers its jobs once the lease
  expires, and counts that as a failed attempt.
- **Fencing:** the claim increments `attempts`, and every later write passes the worker id and the
  attempt number. A worker that lost its lease can't overwrite a newer attempt.
- **Retries:** `fail_job()` re-queues retryable failures with a backoff of 10 s × 2^(n−1), capped
  at one hour, until `max_attempts`. Permanent failures fail at once.
- **Idempotency:** `unique (owner_id, idempotency_key)`. Re-enqueueing the same work returns the
  existing job.
- **Access:** only the service role can create or change jobs: the web server after
  `requireUser()`, and the worker. Users read their own jobs through RLS.

## Consequences

- **No new infrastructure.** Jobs live next to the domain data they describe, are covered by the
  same backups, and are visible in the UI with plain queries under RLS.
- **We own correctness.** Claiming, fencing, backoff, stale-lease recovery, cancellation and
  idempotency are covered by `tests/db/queue.test.ts`, and the worker end to end by
  `tests/db/worker.test.ts`.
- **Polling latency.** An idle worker polls every 2 s, so a new job can wait up to that long. The
  worker claims again as soon as one of its own jobs finishes.
- **Bounded by Postgres.** Fine for this workload. Polling load grows with the number of worker
  processes.
- **No workflow engine.** Stage orchestration (which job follows which, approval gates, resuming a
  run) is application code, written from Milestone 2 onwards.

Revisit this decision if queue throughput or polling load becomes a measurable bottleneck, or if
orchestration needs durable multi-step workflows that are awkward to express as jobs.

## Alternatives considered

- **BullMQ (Redis).** Mature and fast, but it needs Redis as a second datastore. Job state would
  live apart from domain data, enqueueing could not share a transaction with domain writes, and
  user-visible status would need a mirror in Postgres.
- **pg-boss.** A solid Postgres queue for Node that also uses `SKIP LOCKED`. It manages its own
  schema and needs a direct, privileged database connection. Its job rows aren't exposed through
  the Supabase API with RLS, so user-visible status would again need a mirror table.
- **Supabase Queues (pgmq).** Postgres-native messages with visibility timeouts. Messages are queue
  entries, not durable job records with status, progress, result and history, so an own jobs table
  would still be needed for the UI.
- **Hosted workflow services (Inngest, Trigger.dev, Temporal Cloud).** They offer powerful durable
  execution, but add a vendor, a cost and another credential. Rendering still needs our own
  machine with FFmpeg and Chromium, and self-hosted Temporal is heavy for this scale.
