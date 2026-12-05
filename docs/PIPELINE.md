# Production pipeline and jobs

An episode moves through 17 stages, from concept to export. The slow or paid work behind each
stage runs as **jobs** in a Postgres-backed queue, executed by the **worker**: a separate
long-running Node process. Because the state lives in the database, production survives browser
refreshes, server restarts and temporary provider failures.

**Status:** Milestone 1 ships the stage records, the queue, the worker and one job type
(`asset.probe`, media analysis of uploads). No stage runs yet. Each stage runs from the milestone
listed below.

## Stages

Each episode gets one `pipeline_stages` row per stage when it is created. `STAGES` in
`src/shared/domain.ts` is the catalogue, and it mirrors the `pipeline_stage_key` enum in order.

| # | Stage | Phase | Approval gate | Paid | Runs from |
|---|---|---|---|---|---|
| 1 | `concept` | story | | | M2 |
| 2 | `story_development` | story | | ✓ | M2 |
| 3 | `script_generation` | story | | ✓ | M2 |
| 4 | `script_approval` | story | ✓ | | M2 |
| 5 | `character_generation` | design | | ✓ | M3 |
| 6 | `character_approval` | design | ✓ | | M3 |
| 7 | `storyboarding` | design | | ✓ | M3 |
| 8 | `storyboard_approval` | design | ✓ | | M3 |
| 9 | `image_generation` | generation | | ✓ | M3 |
| 10 | `image_approval` | generation | ✓ | | M3 |
| 11 | `video_generation` | generation | | ✓ | M4 |
| 12 | `voice_generation` | generation | | ✓ | M4 |
| 13 | `sound_design` | generation | | ✓ | M4 |
| 14 | `video_assembly` | post | | | M5 |
| 15 | `quality_control` | post | | | M6 |
| 16 | `final_render` | post | | | M5 |
| 17 | `export` | post | | | M5 |

Stage statuses: `pending`, `queued`, `processing`, `awaiting_approval`, `completed`, `failed` and
`cancelled`. Approval gates park the episode in `awaiting_approval` until the user reviews the
output.

`tests/unit/domain.test.ts` checks that script, character, storyboard and image generation are
each followed by their approval gate before any further paid step, and that gates are never paid.

**Ordering note.** `quality_control` comes before `final_render` but is scheduled for Milestone 6,
after rendering (Milestone 5). Until automated QC exists, Milestone 5 runs a basic check in that
stage, covering the scenes, the assets, the aspect ratio and decodable media, so renders are never
blocked.

## Cost approval

The brief requires that credits are never spent silently, and that every expensive operation is
estimated, shown and approved first. The policy:

1. **Request handlers never call paid providers.** They enqueue jobs.
2. **Paid job types can't be enqueued without an approval.** `JOB_DEFINITIONS` marks each type
   `paid` or not. Today `enqueueJob()` and `retryJob()` refuse paid types outright; Milestone 4
   replaces that refusal with a check for an approved `cost_approvals` row.
3. **An estimate comes before every paid batch.** It shows the number of assets to generate and
   the estimated cost from `provider_pricing`, labelled *published* or *estimate*. When prices are
   missing it says the cost is unknown instead of guessing. The user approves or cancels.
4. **Retrying a paid job needs a fresh approval**, because a retry spends again.
5. **Budgets** (`projects.budget_usd_micros`, `profiles.default_budget_usd_micros`) are enforced
   at approval time from Milestone 4.
6. **Every provider call is recorded** in `api_usage` through `recordUsage()`, including failed
   calls that may have been billed (see [PROVIDERS.md](PROVIDERS.md#usage-and-cost)).

## Job queue

The decision and its alternatives are in
[ADR 0002](decisions/0002-postgres-job-queue.md); the schema is in
[DATABASE.md](DATABASE.md#jobs).

### Lifecycle

```
           enqueue_job                claim_jobs (lease)
 (server) ────────────▶ queued ──────────────────────────▶ processing
                          ▲  ▲                               │ │ │
          retry_job       │  │ fail_job (retryable,          │ │ └─ complete_job ─▶ completed
 failed/cancelled ────────┘  │ attempts left) or an expired  │ │
                             │ lease (requeue_stale_jobs)    │ └─── fail_job (permanent or
                             └───────────────────────────────┘      out of attempts) ─▶ failed
                     cancel_job (queued or processing) ─▶ cancelled
```

| Function | Caller | What it does |
|---|---|---|
| `enqueue_job(owner, type, payload, idempotency_key, …)` | web server | Inserts a job. Reusing an idempotency key returns the existing job unchanged, whatever its status; reusing it for a different type is an error. |
| `cancel_job(job, owner)` | web server | Cancels a queued or running job. A running worker notices on its next heartbeat and stops. |
| `retry_job(job, owner)` | web server | Re-queues a failed or cancelled job with a fresh attempt budget. |
| `claim_jobs(worker, types, limit, lease_seconds)` | worker | Takes runnable jobs, highest `priority` first and then by `run_at`, with `FOR UPDATE SKIP LOCKED`. Increments `attempts` and sets a lease. |
| `heartbeat_job(job, worker, attempt, progress, message, lease_seconds)` | worker | Extends the lease and records progress. Returns `false` when this attempt no longer owns the job. |
| `complete_job(job, worker, attempt, result)` | worker | Marks the job completed with a small JSON result. |
| `fail_job(job, worker, attempt, error, retryable)` | worker | Re-queues with backoff or fails for good. Returns the resulting status. |
| `requeue_stale_jobs()` | worker | Recovers jobs whose lease expired (the worker crashed or stalled). This counts as a failed attempt. |

All of them run with the service role only. Users read their own jobs through RLS, and the Jobs
page offers cancel and retry through Server Actions that check the user first.

### Fencing

Every worker write after the claim passes the worker id and the attempt number, and only updates
the row while both still match. Suppose a worker loses its lease, because the job was cancelled or
another worker took it over after expiry. That worker can then no longer complete, fail or report
progress for the job. Its writes match nothing, and the worker aborts the handler.

### Retries and backoff

`job_backoff(attempts)` = 10 s × 2^(attempts − 1), capped at one hour:

| After attempt | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | ≥ 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| Next try in | 10 s | 20 s | 40 s | 80 s | 160 s | 320 s | 640 s | 1280 s | 2560 s | 1 h (cap) |

A job fails for good when an error is permanent (`NonRetryableError`, or a `ProviderError` that is
not retryable) or when it runs out of attempts (`max_attempts`, set per job type in
`JOB_DEFINITIONS`).

### Idempotency

Idempotency keys are derived from the work itself, so the same logical work always maps to the
same key. For example, `idempotencyKeys.assetProbe(id)` gives `asset.probe:<id>`. Enqueueing twice
returns the first job, and `unique (owner_id, idempotency_key)` backs this up. Handlers are
idempotent as well: a job can run more than once, after a crash or an expired lease, and must leave
the same result.

## The worker

`pnpm worker` runs `worker/index.ts` with tsx. At start-up it:

1. loads the `.env*` files the same way Next does (`.env.local` in development), validates the
   configuration and applies the mock-provider production guard;
2. checks that `ffprobe` runs, and exits with install instructions if it doesn't;
3. polls the queue.

| Setting | Value | Source |
|---|---|---|
| Concurrent jobs per process | 2 (1–16) | `WORKER_CONCURRENCY` |
| Lease | 120 s | `worker/index.ts` |
| Heartbeat | every 30 s, and on every progress report | `worker/index.ts` |
| Idle poll | 2 s; the worker also claims again as soon as a job finishes | `worker/index.ts` |
| Stale-lease sweep | every 60 s | `worker/index.ts` |
| ffprobe binary | `ffprobe` on PATH | `FFPROBE_PATH` |

- **Scaling.** Run more worker processes, on the same machine or elsewhere. They coordinate only
  through the jobs table.
- **Shutdown.** On SIGINT or SIGTERM the worker stops claiming and gives running jobs 25 s to
  finish. It then aborts them, and each records a retryable failure so another worker can resume
  after the backoff. A second signal exits immediately.
- **Queue errors.** If the database is unreachable, the worker logs the error and polls again with
  backoff, up to 30 s apart.

## Writing a job handler

1. Add the type to `JOB_DEFINITIONS` in `src/pipeline/jobs.ts`: a zod `payload` schema, a `label`,
   `maxAttempts` and `paid`. The name must be `<domain>.<action>`, for example `script.generate`.
2. Add a deterministic key builder to `idempotencyKeys`.
3. If the job works on a record that lists should link to, extend `jobSubject`.
4. Implement `JobHandler<"your.type">` in `worker/handlers/` and register it in
   `worker/handlers/index.ts`. The `HandlerRegistry` type makes a missing handler a compile error.
5. Add tests in `tests/db/` that run the handler through the real queue.

The handler contract:

- **Idempotent.** Load the current state first and skip work that is already done. Write with
  conditional updates (`.eq("status", …)`) so concurrent user edits win.
- **Owner-scoped.** `ctx.admin` bypasses RLS, so check that every record belongs to
  `ctx.job.owner_id`.
- **Outputs before completion.** Save generated files as assets before returning, so a later
  failure never loses earlier work. Never overwrite an approved asset; create a new one.
- **Permanent and transient errors are different.** Throw `NonRetryableError` for errors a retry
  can't fix, such as invalid input, a missing file or an unsupported format. Throw anything else to
  get a retry with backoff.
- **Cancellable.** Pass `ctx.signal` to every fetch and child process.
- **Observable.** Call `ctx.report(progress, message)` at meaningful steps; it also extends the
  lease.
- **Cleanup.** Use `onFailed` to put domain rows into a final state once no retry will run. For
  example, `asset.probe` marks the asset `failed` there.
- **No silent spending.** A paid handler runs only for a job that carries an approval, and records
  usage for every provider call.

## Existing job types

### `asset.probe`: analyse media

The web app enqueues this job when an uploaded image, video or audio file is registered (asset
status `pending`). It runs these steps:

1. Load the asset. A deleted asset is skipped, a status other than `pending` or `failed` is
   skipped, and an owner mismatch or a non-media kind fails permanently.
2. Stream the file from Storage through a short-lived signed URL into a temporary file, computing
   SHA-256 and the byte count on the way.
3. Run `ffprobe` and parse the output with a zod schema. The worker records:
   - dimensions in *displayed* orientation (the rotation metadata is applied);
   - duration (ignored for still images);
   - the video codec and frame rate;
   - the audio codec, sample rate and channels.

   Cover art embedded in audio files is ignored.
4. Save the dimensions, duration, checksum, size and `metadata.media`, and mark the asset `ready`.
   The update only applies while the asset is still `pending` or `failed`.

A file that isn't valid media fails at once; there is no point retrying it. A missing ffprobe or a
timeout is retryable. After the last attempt the asset becomes `failed`, and its page offers
**Analyse again**.

## Still to build

These items are planned (see the [checklist](CHECKLIST.md)):

- the stage orchestrator, which advances stages, creates jobs per stage and parks episodes at
  approval gates (Milestone 2 onwards);
- `cost_approvals` and budget enforcement (Milestone 4);
- per-provider rate limits (Milestone 4);
- resumable end-to-end runs, the `/produce-episode` command and automated QC (Milestone 6);
- Realtime updates instead of polling on the Jobs and asset pages.
