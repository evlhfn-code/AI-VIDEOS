# StoryForge AI — Architecture

StoryForge AI turns a one-line story concept into a finished vertical (1080×1920) MP4. It is a
web application with its own database, job queue and worker. Claude Code is used to *build* it,
not to *run* it: production keeps working when no Claude Code session is open.

This document is the source of truth for how the system fits together. Decisions with
trade-offs are recorded in [`decisions/`](decisions/).

---

## 1. System overview

```
┌──────────────────────────── Browser ─────────────────────────────┐
│  Next.js UI (React 19, Tailwind v4, Motion)                      │
│  Dashboard · Story · Universe · Character · Storyboard · Image   │
│  Video · Voice · Sound · Editor (Remotion Player) · Export       │
└──────────────┬───────────────────────────────────────────────────┘
               │ Server Actions / Route Handlers (session cookie)
┌──────────────▼───────────────────────────────────────────────────┐
│  Next.js server (Node runtime)                                   │
│  src/server   — data access layer, domain services, auth guard   │
│  src/pipeline — job registry, approvals, cost estimates          │
│  Never calls paid providers directly from a request: it enqueues │
└──────────────┬───────────────────────────────────────────────────┘
               │ supabase-js: reads + user edits with the user's JWT (RLS);
               │ job writes with the service role, scoped to that user
┌──────────────▼───────────────────────────────────────────────────┐
│  Supabase                                                         │
│  Postgres: domain tables, jobs queue, api_usage ledger, pricing  │
│  Auth: email + password                                           │
│  Storage: private `assets` bucket, path = <owner_id>/...         │
└──────────────▲───────────────────────────────────────────────────┘
               │ service-role client (server only)
┌──────────────┴───────────────────────────────────────────────────┐
│  Worker (`pnpm worker`, long-running Node process)               │
│  Claims jobs (FOR UPDATE SKIP LOCKED), runs stage handlers,      │
│  calls providers through adapters, writes assets + usage rows,   │
│  renders with Remotion + FFmpeg                                  │
└──────────────┬───────────────────────────────────────────────────┘
               │ HTTPS (server-side keys only)
     Claude API · ElevenLabs · image provider · video provider
```

Two processes share one codebase:

| Process | Entry | Responsibility |
|---|---|---|
| Web | `next start` | UI, auth, CRUD, approvals, enqueueing work, previews |
| Worker | `pnpm worker` (`worker/index.ts`) | Every slow or paid operation: LLM calls, image/video/voice generation, media probing, rendering |

Request handlers never wait on a provider. They write a job row and return; the UI reads job and
stage status from the database. That is what lets production survive browser refreshes and
server restarts.

## 2. Repository layout

```
src/
  app/                 Next.js routes only (thin: parse input, call services, render)
    (auth)/            login, signup
    (studio)/          authenticated app shell + modules
    auth/confirm/      route handler for links in auth emails (sign-in, sign-up and sign-out
                       are Server Actions in (auth)/actions.ts)
  components/
    ui/                design system primitives (no data access)
    layout/            app shell, sidebar, page headers
    <module>/          feature components per studio module
  server/              server-only code (`import "server-only"`)
    supabase/          clients: server (user session, RLS), admin (service-role factory shared
                       with the worker), service (the web process's service-role client)
    auth.ts            requireUser(), the data-access-layer entry point
    services/          domain services: projects, episodes, assets, usage, dashboard
  config/              env-schema.ts: environment schema shared by web and worker
  lib/                 small shared helpers: cn(), logger factory, signed upload
  pipeline/            job registry (types, payload schemas, labels, paid flag), idempotency keys
  providers/           provider interfaces, registry, cost estimation + usage ledger;
                       adapters arrive in M2–M4 (adapters/)
  render/              Remotion compositions and render service            (M5)
  shared/              client-safe: domain vocabulary (stages, labels), zod schemas, formatting,
                       generated database types
  proxy.ts             session refresh + redirects (Next 16 "proxy"; not the authorization layer)
worker/                worker entry point, runner, job handlers, media helpers (ffprobe, download)
supabase/
  migrations/          SQL migrations (the only way the schema changes)
  config.jsonc         local Supabase stack configuration
tests/
  unit/                vitest, no network
  db/                  vitest against local Supabase (RLS, privileges, queue, worker end to end)
  e2e/                 Playwright smoke tests against a running app
.claude/
  skills/              six custom Claude Code skills (M2)
  commands/            /produce-episode and friends (M6)
docs/                  architecture, schema, providers, pipeline, decisions, checklist
```

Rules: `src/app` contains no business logic; `src/shared` imports nothing from `server`,
`providers`, `pipeline` or `worker`; provider SDKs are imported only inside `src/providers`.

## 3. Technology choices

| Concern | Choice | Why |
|---|---|---|
| Framework | Next.js 16 (App Router, Cache Components, Turbopack) | Server Components keep data access on the server; Server Actions for mutations |
| Language | TypeScript, `strict` | One type system across UI, server, worker |
| Styling | Tailwind CSS v4 + own token-based design system | Tokens in `globals.css` `@theme`; primitives in `components/ui` |
| Motion | CSS animations + `motion` (Framer Motion's successor) | CSS for page entry and loading states (works without JavaScript, honours reduced motion); `motion` for interactive transitions such as the upload queue |
| Database/Auth/Storage | Supabase (Postgres 17) | RLS for multi-user safety; Storage for media; one service |
| Validation | zod v4 | Shared schemas for forms, actions, job payloads, provider I/O |
| Jobs | Postgres-backed queue (own `jobs` table) | No extra infrastructure; transactional with domain writes; visible in UI. See [ADR 0002](decisions/0002-postgres-job-queue.md) |
| Video composition | Remotion (M5) | Programmatic React compositions, browser preview via `@remotion/player` |
| Media processing | FFmpeg / ffprobe | Probing uploads, transcoding, loudness, final mux |
| Worker runtime | tsx (TypeScript, path aliases) | Same source as the web app; no separate build step |
| Logging | pino (JSON) | Structured logs in web and worker |
| Tests | vitest (unit + db), Playwright (e2e) | |

## 4. Data model

The full schema, per table and per milestone, is in [`DATABASE.md`](DATABASE.md). Summary:

- **Ownership.** Every row carries `owner_id` (defaults to `auth.uid()`). RLS policies allow a
  user to see only their own rows, and column privileges limit which columns they may change.
  A trigger (`enforce_owner_consistency`) rejects any row that references another user's data and
  any change of `owner_id`, for every writer including the service role.
- **Server-managed state.** Jobs, pipeline stages, the usage ledger, pricing and asset processing
  results are written only by the server or worker with the service role. A user's token cannot
  enqueue work, mark a stage complete or approve an asset through the API.
- **Story domain.** `universes` → `lore_entries`, `characters`, `character_relationships`;
  `projects` (optionally in a universe) → `episodes` → `scripts` (versioned) →
  `storyboard_scenes`.
- **Production.** `pipeline_stages` (one row per stage per episode), `jobs` (the queue),
  `cost_approvals` (estimate + decision before paid work), `qc_reports`.
- **Media.** `assets` is the single registry for every file: uploads, character references,
  scene images, clips, narration, music, renders. Files live in the private `assets` bucket at
  `<owner_id>/<project_id|unsorted>/<kind>/<asset_id>.<ext>`.
- **Money.** `api_usage` is an append-only ledger with one row per external API call;
  `provider_pricing` holds the configured unit prices, each marked as provider-published or
  estimate.

Approved assets are never overwritten. Regeneration creates a new asset row; approval moves a
pointer (e.g. `storyboard_scenes.approved_image_asset_id`, `characters.reference_asset_id`).

## 5. Provider abstraction

Details in [`PROVIDERS.md`](PROVIDERS.md). Every external service sits behind an interface per
capability:

```ts
interface LanguageModelProvider { generateText(); generateObject<T>(schema) }
interface ImageProvider         { capabilities; generate(request) }
interface VideoProvider         { capabilities; submit(request); poll(id) }
interface VoiceProvider         { capabilities; listVoices(); synthesize(request) }
interface AudioProvider         { capabilities; generateSfx(); generateMusic() }
```

- Each adapter declares **capabilities** (reference images supported? max references? durations?
  aspect ratios? word timestamps?). Callers check capabilities instead of assuming.
- Each adapter returns **usage** (units consumed) with its result; the caller writes the
  `api_usage` row through one function, `recordUsage()`, so nothing is spent unrecorded.
- A **registry** picks adapters from environment variables (`LLM_PROVIDER=anthropic|mock`, …) and
  reports each capability's state honestly: `live`, `mock`, `missing_credentials`,
  `not_implemented` (adapter arrives in a later milestone) or `unconfigured`.
- **Mock adapters** arrive with the milestone that first needs each capability. They produce
  deterministic local output, write usage with `is_mock = true` and zero cost, and the UI shows a
  persistent *Mock providers* badge whenever one is configured. The worker refuses to start in
  production with a mock provider unless `ALLOW_MOCK_PROVIDERS=true`.

## 6. Production pipeline and jobs

Details in [`PIPELINE.md`](PIPELINE.md).

- 17 stages, from concept to export. Each episode has one `pipeline_stages` row per stage with
  status `pending | queued | processing | awaiting_approval | completed | failed | cancelled`.
- Approval gates (script, characters, storyboard, images, plus a cost approval before every paid
  batch) park the stage in `awaiting_approval`. Nothing paid runs without an approved
  `cost_approvals` row.
- Jobs are rows in `jobs`, created only by server code (`enqueue_job()`, service role). The worker
  claims them with `claim_jobs()` (`FOR UPDATE SKIP LOCKED`), holds a lease, and reports
  `complete_job()` / `fail_job()`, passing the attempt number as a fencing token so a worker whose
  lease expired cannot overwrite a newer attempt. Failures retry with exponential backoff up to
  `max_attempts`; expired leases are recovered by `requeue_stale_jobs()` with the same backoff.
- `idempotency_key` is unique per owner: enqueueing the same work twice returns the existing job,
  and a job whose output already exists is not run again.
- Every stage writes its outputs as assets before marking itself complete, so a later failure
  never loses earlier work. A run can be resumed from the first non-completed stage.

## 7. Security

- Provider keys and the Supabase secret key are read only in server code
  (`import "server-only"`) and the worker. Nothing secret uses a `NEXT_PUBLIC_` prefix.
- RLS is enabled on every table and every view is `security_invoker`. `anon` has no access to
  anything, and authenticated users can execute no database function directly. These invariants
  are asserted by `tests/db/privileges.test.ts`, so a migration that forgets them fails CI.
- Security headers (frame denial, nosniff, referrer and permissions policy) are set for every
  route; a nonce-based Content-Security-Policy is tracked in the checklist.
- Every Server Action and Route Handler re-checks the user with `requireUser()`; the proxy only
  refreshes the session and redirects, it is not the authorization layer.
- Storage objects are private; the UI gets short-lived signed URLs.
- Input is validated with zod at the boundary (forms, actions, job payloads, provider responses).

## 8. Environments

| Mode | How it runs |
|---|---|
| Local development | `pnpm db:start` (Supabase in Docker) + `pnpm dev` + `pnpm worker`. No provider is configured by default; mock adapters can be selected with `*_PROVIDER=mock` once they exist (from Milestone 2). |
| Production | Hosted Supabase project; web on any Node host; worker as a long-running process with FFmpeg and Chromium (Remotion). Not deployed until you ask. |

Configuration is validated with one zod schema, `src/config/env-schema.ts`: the web app checks it
on first use (`src/server/env.ts`), the worker at start-up. Every variable is listed in
[`../.env.example`](../.env.example); setup steps are in the [README](../README.md).

## 9. Milestones

| # | Milestone | Scope |
|---|---|---|
| 1 | Foundation | App setup, design system, schema + RLS, auth, dashboard, projects, episodes, asset library + uploads, job queue + worker (media analysis), provider interfaces and registry, cost ledger, CLAUDE.md, docs |
| 2 | Story engine | Story Studio, Universe Manager, Character Studio, Claude LLM adapter, six custom skills, continuity checks |
| 3 | Storyboard + images | Storyboard Studio, image provider adapter(s), character reference sheets, approvals, prompt management |
| 4 | Audio + video generation | ElevenLabs adapter, image-to-video adapter(s), worker handlers, generation tracking, cost approvals and budgets |
| 5 | Video editing | Remotion compositions, timeline editor, word-level captions, audio sync, effects, render + export |
| 6 | Automation | End-to-end orchestration, slash commands, automated QC, failure recovery, resumable runs, e2e tests |

Progress is tracked in [`CHECKLIST.md`](CHECKLIST.md).
