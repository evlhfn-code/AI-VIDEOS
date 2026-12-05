# Database

StoryForge AI stores everything in one Supabase project: Postgres 17, Auth and Storage. The
schema lives in [`supabase/migrations/`](../supabase/migrations/). Milestone 1 is one migration,
`20261205000001_foundation.sql`. This document explains the schema's rules and its tables; the
migration is the authority on exact details.

## Conventions

| Rule | How it is enforced |
|---|---|
| Every user-owned row has an owner. | `owner_id uuid not null`, which defaults to `auth.uid()` where users insert directly. |
| Users see only their own rows. | RLS is on for every table. Policies compare `owner_id = (select auth.uid())`; wrapping the call in a sub-select makes Postgres evaluate it once per query. |
| Users change only the columns they own. | `update` is revoked table-wide and re-granted per column (see [Privileges](#privileges)). |
| A row can't reference another user's data. | The `enforce_owner_consistency` trigger checks every reference column, for every writer **including the service role**. It also forbids changing `owner_id`. |
| Server-managed state is written by trusted code only. | `jobs`, `pipeline_stages`, `api_usage` and `provider_pricing` take no writes from signed-in users. Asset processing results (dimensions, checksum, status) are written by the worker. |
| Money is exact. | Integer micro-USD (`*_usd_micros`, 1 USD = 1,000,000). Unit prices use `numeric(20,6)` because a single token can cost a fraction of a micro-dollar. |
| Functions are hardened. | Every function sets `search_path = ''` and schema-qualifies names. EXECUTE is revoked from `public`, `anon` and `authenticated`, then granted to `service_role` where needed. |
| Read models respect RLS. | Every view is `security_invoker = true`, so a user querying it sees only their own rows. |

`tests/db/privileges.test.ts` asserts the last three invariants for every table, view and function
in `public`. A future migration that forgets them fails the suite.

## Enums

| Enum | Values |
|---|---|
| `genre` | `overpowered_protagonist`, `fantasy`, `dark_fantasy`, `supernatural`, `revenge`, `reincarnation`, `psychological_horror`, `mystery`, `science_fiction`, `action`, `comedy` |
| `project_status` | `active`, `archived` |
| `episode_status` | `draft`, `in_production`, `awaiting_approval`, `completed`, `failed`, `archived` |
| `pipeline_stage_key` | the 17 stages, in pipeline order (see [PIPELINE.md](PIPELINE.md)) |
| `stage_status` | `pending`, `queued`, `processing`, `awaiting_approval`, `completed`, `failed`, `cancelled` |
| `job_status` | `queued`, `processing`, `completed`, `failed`, `cancelled` |
| `asset_kind` | `image`, `video`, `audio`, `document`, `other` |
| `asset_role` | `upload`, `character_reference`, `environment_reference`, `scene_image`, `scene_clip`, `narration`, `dialogue`, `sfx`, `music`, `ambience`, `subtitles`, `final_render`, `thumbnail`, `other` |
| `asset_status` | `pending`, `ready`, `approved`, `rejected`, `archived`, `failed` |
| `asset_source` | `upload`, `generated`, `render` |
| `cost_source` | `provider_reported`, `price_table_estimate`, `unknown`, `mock` |

The app's vocabulary in `src/shared/domain.ts` must match these enums exactly;
`tests/unit/domain.test.ts` compares it with the generated types.

## Tables

### `profiles`

One row per auth user, created by the `on_auth_user_created` trigger (`handle_new_user`). The
display name comes from sign-up metadata, falling back to the email's local part. The trigger is
written defensively (it truncates the name and uses `on conflict do nothing`), because a failure
would block sign-up.

| Column | Notes |
|---|---|
| `id` | = `auth.users.id`; cascades on user deletion |
| `display_name` | ≤ 80 characters; user-editable |
| `default_budget_usd_micros` | default budget for new projects; user-editable. Budgets are enforced from Milestone 4. |

### `universes`

Persistent fictional worlds that projects can share. Milestone 1 has the core columns: `name`,
`logline`, `description`, `genre`, `tone` and `visual_style`. Lore, characters and relationships
arrive in Milestone 2 as their own tables. There is no universe UI yet.

### `projects`

| Column | Notes |
|---|---|
| `universe_id` | optional; `set null` when the universe is deleted |
| `title`, `concept`, `logline`, `genre`, `tone` | the brief |
| `target_duration_s` | 30, 45, 60 or 90 |
| `status` | `active` or `archived` (the UI archives; it does not delete) |
| `budget_usd_micros` | optional; enforced from Milestone 4 |
| `cover_asset_id` | optional asset; `set null` when the asset is deleted |

### `episodes`

| Column | Notes |
|---|---|
| `project_id` | cascades on project deletion |
| `number` | assigned by `assign_episode_number` when omitted. The trigger locks the project row, so concurrent inserts can't take the same number; `unique (project_id, number)` backs it up. |
| `status`, `current_stage` | set by the pipeline. The insert policy only accepts `draft` with no current stage. |
| `target_duration_s` | 30, 45, 60 or 90 |

Creating an episode also creates its 17 `pipeline_stages` rows (the `episodes_create_stages`
trigger).

### `pipeline_stages`

One row per stage per episode, `unique (episode_id, stage)`. `position` follows the enum order.
`requires_approval` is true for the four approval stages. Users can read the rows but not write
them. The columns `status`, `attempts`, `started_at`, `completed_at`, `error` and `output`
(jsonb) are for the orchestrator, which arrives in Milestone 2 and later.

### `assets`

The single registry for every stored file: uploads, references, generated images and clips,
audio and renders.

| Column | Notes |
|---|---|
| `kind`, `role`, `source` | what the file is, what it's for, where it came from |
| `status` | `pending` while media analysis runs, then `ready` (or `failed`). `approved` assets can't be deleted. |
| `storage_bucket`, `storage_path` | the object in Storage; `unique (storage_bucket, storage_path)` |
| `mime_type`, `size_bytes` | read back from Storage at registration, not trusted from the browser |
| `width`, `height`, `duration_ms`, `checksum_sha256` | written by the `asset.probe` job. Width and height are the *displayed* orientation, so a rotated phone video is portrait. |
| `provider`, `model`, `prompt`, `job_id` | generation provenance (Milestones 3–4) |
| `tags` | up to 20; GIN-indexed |
| `metadata` | jsonb; `metadata.media` holds the probe's codec, frame rate, rotation, sample rate and channel details |

The insert policy only lets users register their own **uploads**: `source = 'upload'`, status
`pending` or `ready`, a path inside their own storage folder, and no processing results or
provenance. Users may edit `title`, `tags`, `project_id` and `episode_id`.

### `jobs`

The work queue. Users read their own jobs, and only the service role writes them. Columns,
functions and semantics are described in [PIPELINE.md](PIPELINE.md#job-queue). Key constraints:

- `type` must match `^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$`, for example `asset.probe`;
- `unique (owner_id, idempotency_key)` prevents duplicate jobs;
- `max_attempts` is between 1 and 20, and `progress` between 0 and 100;
- partial indexes serve the claim query (`status = 'queued'`) and the stale-lease sweep
  (`status = 'processing'`).

### `provider_pricing`

Unit prices per `(provider, model, operation, unit, effective_from)`. This table is global, not
per user. Signed-in users can read it; only operators write it, with SQL. `is_estimate` marks a
figure that wasn't copied from the provider's published pricing, and `source_url` records where it
came from. **No prices are seeded**, because figures must never be invented. See
[PROVIDERS.md](PROVIDERS.md#adding-prices) for how to add them.

### `api_usage`

An append-only ledger with one row per external API call, successful or not.

| Column | Notes |
|---|---|
| `project_id`, `episode_id`, `job_id` | attribution; each is `set null` when its target is deleted, so the money record survives |
| `provider`, `model`, `operation`, `request_count` | what was called |
| `units` | jsonb, e.g. `{"input_tokens": 812, "output_tokens": 1450}` |
| `credits` | provider credits, for providers that bill in credits |
| `cost_usd_micros`, `cost_source` | `null` exactly when `cost_source = 'unknown'` (a CHECK constraint). `mock` rows must have `is_mock` and a cost of 0. |
| `succeeded`, `error`, `is_mock` | outcome |

Rows are written only by `recordUsage()` in `src/providers/usage.ts` (service role).

## Views (read models)

The API returns at most 1000 rows per request (`max_rows`), so summaries read these aggregates,
never raw ledger rows.

| View | Purpose |
|---|---|
| `episode_progress` | completed, failed, awaiting and total stages per episode, plus the next stage |
| `workspace_stats` | one row of headline counts: projects, episodes, assets, storage bytes, active and failed jobs |
| `status_counts` | episode, stage and job counts by status |
| `usage_daily` | API usage per UTC day and provider: requests, known cost, unknown-cost requests, estimated cost, failures, mock calls |
| `usage_daily_by_project` | the same per project |

## Storage

There is one private bucket, `assets`, with a 500 MiB limit per file. It accepts PNG, JPEG, WebP,
GIF and AVIF images, `video/*`, `audio/*`, and the document types PDF, plain text, Markdown, JSON,
WebVTT and SubRip. SVG is excluded because it can carry script. `src/shared/storage.ts` mirrors
this list, and the two must stay in step.

Object paths are `<owner_id>/<project_id | unsorted>/<kind>/<asset_id>.<ext>`. The storage
policies let a user read and write only objects whose first path segment is their own id. The
browser uploads straight to Storage with a signed upload URL, and files are shown through signed
URLs that expire after an hour.

Deleting an asset removes its row first and then the file. If removing the file fails, the file
is orphaned but no row ever points at a missing file. Database cascades don't remove Storage
objects; cleanup is tracked in the [checklist](CHECKLIST.md).

## Privileges

RLS decides *which rows* a role can touch; privileges decide *which operations and columns*.

| Table | `authenticated` can |
|---|---|
| `profiles` | select own; update `display_name`, `default_budget_usd_micros` |
| `universes` | select, insert and delete own; update `name`, `logline`, `description`, `genre`, `tone`, `visual_style` |
| `projects` | select, insert and delete own; update `universe_id`, `title`, `concept`, `logline`, `genre`, `tone`, `target_duration_s`, `status`, `budget_usd_micros`, `cover_asset_id` |
| `episodes` | select and delete own; insert drafts; update `title`, `synopsis`, `target_duration_s` |
| `assets` | select own; insert own uploads; update `title`, `tags`, `project_id`, `episode_id`; delete own unless approved |
| `pipeline_stages`, `jobs`, `api_usage` | select own |
| `provider_pricing` | select |
| all views | select (RLS applies through `security_invoker`) |

`anon` has no privileges on anything. No database function is executable by `authenticated`. The
queue functions (`enqueue_job`, `cancel_job`, `retry_job`, `claim_jobs`, `heartbeat_job`,
`complete_job`, `fail_job`, `requeue_stale_jobs`, `job_backoff`) are granted to `service_role`
only. Trigger functions don't need EXECUTE to fire.

## Deleting data

- Deleting an auth user cascades to every row they own.
- Deleting a project cascades to its episodes and their stages. Assets, jobs and usage rows that
  referenced it keep existing with `project_id = null`.
- The UI offers archive, not delete, for projects. Account deletion is not in the UI.

## Changing the schema

1. Create a migration: `pnpm exec supabase migration new <name>`.
2. Follow the conventions above. For a new user-owned table: RLS, policies, column grants, the
   owner-consistency and `updated_at` triggers, and indexes for its main queries.
3. **If the migration adds functions, end it with the function-privileges `do $$ … $$` block**
   from the foundation migration. Then grant `execute` to `service_role` for functions the server
   or worker calls.
4. Run `pnpm db:reset` (rebuilds the local database and **wipes local data**), then
   `pnpm db:types`.
5. Update `src/shared/domain.ts` if an enum changed, then run `pnpm test:all`.

Never edit a migration after it has been applied to a shared or hosted database; write a new one.
The foundation migration has not been applied anywhere except local development databases.

## Planned tables

These are not built yet; they will land with the milestone that needs them.

| Milestone | Tables |
|---|---|
| 2 (story engine) | `lore_entries`, `characters`, `character_relationships`, `scripts` (versioned) |
| 3 (storyboard and images) | `storyboard_scenes` (with approved-asset pointers) |
| 4 (audio and video) | `cost_approvals` (estimate, asset count, decision) and budget enforcement |
| 6 (automation) | `qc_reports` |
