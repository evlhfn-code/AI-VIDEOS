@AGENTS.md

# StoryForge AI: guide for Claude Code

StoryForge AI turns a one-line story concept into a finished vertical (1080×1920) MP4. It is a
Next.js web app plus a long-running worker. Both share one TypeScript codebase and one Supabase
project. Claude Code builds the app, but it is never part of the production runtime: production
must keep working with no Claude Code session open.

Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), which explains how the system fits
together. [docs/CHECKLIST.md](docs/CHECKLIST.md) lists what is done, what comes next and the known
gaps. **Status:** Milestone 1 (the foundation) is complete. Nothing generates media yet, and no
provider adapter exists.

## Ask the user before

- spending paid API credits. That includes any call to a real provider, even a quick test;
- deploying anything publicly;
- deleting existing user data;
- making irreversible changes, such as rewriting shared history or dropping tables or columns
  that hold data;
- enabling expensive background automation.

## Honesty rules

- Never return a fake API response outside a mock provider. Mock output is for development only:
  it is recorded with `is_mock = true` and zero cost, and the UI flags it with a badge.
- Never invent a price or a cost. A cost comes from one of three places: the provider's report,
  a `provider_pricing` row (labelled as published or as an estimate), or nowhere. In the last case
  it is `unknown` (null), never a default of 0.
- An integration counts as working only after it has run against the real provider, with the
  user's approval for the spend. Until then the registry reports it as `not_implemented` or
  `missing_credentials`, and the docs say so.
- Never present placeholder UI as a finished feature. A stage that cannot run yet names the
  milestone that enables it.

## Commands

| Command | What it does |
|---|---|
| `pnpm db:start` / `pnpm db:stop` | Start or stop local Supabase (Docker). Starting applies the migrations. |
| `pnpm db:reset` | Rebuild the local database from the migrations. **Wipes local data.** |
| `pnpm db:types` | Regenerate `src/shared/database.types.ts` after a schema change. |
| `pnpm dev` | Start the web app on http://localhost:3000. |
| `pnpm worker` | Start the background worker. `pnpm worker:dev` restarts it on file changes. |
| `pnpm lint` / `pnpm typecheck` | Run ESLint, or `next typegen && tsc --noEmit`. |
| `pnpm test` | Run the unit tests (no network). |
| `pnpm test:db` | Run the database and worker tests against local Supabase. |
| `pnpm test:all` | Run both vitest projects. |
| `pnpm test:e2e` | Run the Playwright smoke test. It needs the app (`pnpm build && pnpm start`) and `pnpm worker` running. |

Before every commit, run `pnpm lint && pnpm typecheck && pnpm test:all`. After a UI or routing
change, also run `pnpm build` and the e2e smoke test.

## Project architecture

| Path | Contents |
|---|---|
| `src/app` | Routes only. A route parses input with zod, calls a service and renders. No business logic. |
| `src/server` | Server-only code (`import "server-only"`): Supabase clients, `requireUser()` and the domain services in `services/`. |
| `src/pipeline` | The job registry (type, payload schema, label, retry budget, `paid` flag) and idempotency keys. |
| `src/providers` | Provider interfaces, the registry, cost estimation and the usage ledger. Vendor SDKs are imported only here. |
| `src/shared` | Client-safe code: domain vocabulary, zod schemas, formatting and the generated database types. It imports nothing from `server`, `providers`, `pipeline` or `worker`. |
| `src/config/env-schema.ts` | The environment schema, shared by the web app and the worker. |
| `src/components` | `ui/` holds the design-system primitives (no data access), `layout/` the app shell, and the other folders one feature module each. |
| `worker/` | The worker (`pnpm worker`). It claims jobs and runs one handler per job type. |
| `supabase/migrations` | SQL migrations. They are the only way the schema changes. |

The worker runs under tsx, outside Next. It therefore **must not import any module that imports
`server-only`**: `src/server/env.ts`, `src/server/supabase/service.ts`, `src/server/auth.ts`,
`src/server/logger.ts` or anything in `src/server/services/`. It uses `@/config/env-schema`,
`@/server/supabase/admin` and `@/lib/logger` instead.

### Next.js 16 in this repo

- `cacheComponents` and `partialPrefetching` are on. Code that reads the clock, randomness or the
  request must run at request time: after `await cookies()`, `headers()`, `connection()` or
  `io()` (from `next/cache`). `createSupabaseServerClient()` already awaits `io()`, so everything
  that runs after it is request-time.
- Wrap each data-dependent section in `<Suspense>` with a skeleton marked `aria-busy="true"`.
- `src/proxy.ts` replaces middleware in Next 16. It refreshes the session and redirects signed-out
  visitors, but it is not the authorization layer.
- Next keeps recently visited routes mounted but hidden. DOM queries in tests must therefore
  target the visible `#main`.
- Before you use a Next API this repo doesn't use yet, read its guide in
  `node_modules/next/dist/docs/`.

## Development standards

- TypeScript runs in strict mode. Validate every boundary with zod: forms, actions, job payloads,
  provider responses and ffprobe output.
- Structured logging uses pino: `src/server/logger.ts` in the web app and `createLogger` from
  `src/lib/logger.ts` in the worker. Log ids and messages, never keys, tokens or passwords.
- Money is stored as integer micro-USD (`*_usd_micros`, 1 USD = 1,000,000) and displayed with
  `formatUsd`.
- UI: the design tokens live in `src/app/globals.css` (`@theme`). Primitives in
  `src/components/ui` use CVA variants and `cn`. Reuse a primitive before writing a new one.
  Charts follow the conventions in `src/components/charts`: one hue per job, text in text colours,
  and a table or list fallback.
- Keep the docs current. Tick items in `docs/CHECKLIST.md` as they land, and record every decision
  that has trade-offs as an ADR in `docs/decisions/`.

## API conventions

- Mutations are Server Actions in `src/app/**/actions.ts`. Each one calls `requireUser()`, parses
  its input with zod, calls a service and then `revalidatePath`. It returns `FormState`;
  unexpected errors go through `actionFailure()`, which logs the full error and shows the user a
  safe message.
- Use a Route Handler only where a URL is required (`/auth/confirm`).
- Server Components read through services with the user-bound client, so RLS applies.
- A request handler never calls a paid provider and never waits on slow work. It enqueues a job
  and returns; the UI then reads job and stage status from the database.
- Large files go from the browser straight to Storage with a signed upload URL
  (`createUploadIntent`, then the upload, then `finalizeUpload`). They never pass through a Server
  Action.

## Database conventions

Details are in [docs/DATABASE.md](docs/DATABASE.md).

- Every user-owned table has `owner_id uuid not null default auth.uid()` and RLS policies on
  `owner_id = (select auth.uid())`. It also gets the `enforce_owner_consistency` and
  `set_updated_at` triggers.
- Users may update only the columns granted to them explicitly (`grant update (col, …)`). The
  service role writes all server-managed state: jobs, pipeline stages, the usage ledger, pricing
  and asset processing results.
- Views use `security_invoker = true`. Functions set `search_path = ''` and schema-qualify every
  name.
- **Every migration that adds functions ends with the function-privileges `do $$ … $$` block**
  copied from the foundation migration. It then grants `execute` to `service_role` explicitly where
  needed. Without the block, `tests/db/privileges.test.ts` fails.
- After a schema change, run `pnpm db:reset && pnpm db:types`. If you changed an enum, update
  `src/shared/domain.ts` to match; `tests/unit/domain.test.ts` checks the two agree.
- Never edit a migration that has been applied to a shared or hosted database: add a new one. The
  foundation migration has not been deployed anywhere yet.
- The API returns at most 1000 rows per request, so aggregate in SQL views. Never fetch raw ledger
  rows to sum them.

## Provider interfaces

Details are in [docs/PROVIDERS.md](docs/PROVIDERS.md).

- `src/providers/types.ts` defines one interface per capability: LLM, image, video, voice and
  audio. Every adapter declares its `capabilities`, and callers check them instead of assuming.
- Every adapter call returns `usage`. The caller records it with `recordUsage()`, which is the only
  write path into `api_usage`. Failed calls that may have been billed are recorded too.
- Adapters throw `ProviderError` with `retryable` set, because the queue's retry and backoff
  depend on it.
- `src/providers/registry.ts` reports each capability's mode. Set `implemented: true` only once
  the adapter exists and has been tested against the real provider.

## Production pipeline

Details are in [docs/PIPELINE.md](docs/PIPELINE.md).

- Each episode has 17 stages. `STAGES` in `src/shared/domain.ts` mirrors the
  `pipeline_stage_key` enum. Four stages are approval gates, and paid stages run only after the
  user approves a cost estimate (Milestone 4).
- The job lifecycle:
  1. Server code calls `enqueueJob()` with the service role.
  2. The worker takes the job with `claim_jobs`, which uses `FOR UPDATE SKIP LOCKED` and a lease.
  3. While it works, it calls `heartbeat_job`.
  4. It finishes with `complete_job` or `fail_job`, passing the attempt number as a fencing token.

  Retryable failures back off 10 s × 2^(attempt − 1), capped at 1 h.
- To add a job type:
  1. Add it to `JOB_DEFINITIONS` with its payload schema, label, `maxAttempts` and `paid` flag.
  2. Derive its idempotency key from the work it does, in `idempotencyKeys`.
  3. Write a handler in `worker/handlers/` and register it in `worker/handlers/index.ts`.
- Handlers must be idempotent and safe to run again:
  - check the current state first, and write with conditional updates;
  - save outputs as assets before reporting completion;
  - throw `NonRetryableError` for permanent failures;
  - honour `ctx.signal`;
  - never spend credits without an approval.

## Security rules

- Secrets (`SUPABASE_SECRET_KEY` and the provider keys) are read only in server code and in the
  worker. They never get a `NEXT_PUBLIC_` prefix, are never logged and never reach the browser.
  The registry reports variable names, never values.
- Authorization means `requireUser()` in every page, Server Action and Route Handler, backed by
  RLS. The proxy does not authorize anything.
- The service-role client bypasses RLS. Use it only for server-managed writes, after
  `requireUser()`, and always scope them to `ctx.user.id`.
- Storage is private, and files are served through short-lived signed URLs. Object paths start
  with the owner's id, which the storage policies depend on.
- Every redirect target goes through `safeRedirectPath()`.
- `anon` has no access to anything, and signed-in users cannot execute any database function.

## Testing requirements

- New behaviour ships with tests, and every bug fix gets a regression test.
- Unit tests (`tests/unit`) cover pure logic: schemas, formatting, cost estimation, ffprobe
  parsing and the registries. They use no network.
- Database tests (`tests/db`) cover RLS, privileges, queue semantics and worker handlers against
  local Supabase. **Stop any running `pnpm worker` first**: it would claim the test jobs.
- The worker's media tests need `ffmpeg` and `ffprobe` on PATH, and are skipped without them.
- The e2e smoke test (`tests/e2e/smoke.mjs`) walks the main user journey. On a new machine, run
  `pnpm exec playwright install chromium` once before it.
- Automated tests never call a paid provider. Live provider checks are manual and opt-in, and
  need the user's approval.
