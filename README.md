# StoryForge AI

StoryForge AI is an AI production studio for short-form animation. Its goal is to turn a one-line
story concept into a finished vertical (1080×1920) MP4 for TikTok, Reels and Shorts. Story
writing, storyboards, image and video generation, voice, sound and editing run as a tracked,
approval-gated pipeline.

> **Status: Milestone 1 of 6 (Foundation) is complete.** The studio runs end to end for projects,
> episodes, asset uploads and background jobs. **AI generation is not built yet.** The story engine
> (Claude) arrives in Milestone 2, and the pipeline stages show the milestone that enables each
> one. See [the checklist](docs/CHECKLIST.md).

## What works today

- **Accounts:** email and password sign-up and sign-in. Every user sees only their own data,
  enforced by row-level security in Postgres.
- **Dashboard:**
  - headline numbers and active productions;
  - pipeline and job status;
  - 30-day spend and provider usage;
  - recent projects and uploads, failed jobs.
- **Projects and episodes:** create, edit and archive projects (genre, tone, target duration,
  budget). Each episode tracks its 17 production stages, with approval gates and paid stages
  marked.
- **Asset library:**
  - uploads go straight to private storage (up to 500 MiB per file);
  - filter by type, project, title and tag;
  - each file has a detail page with a preview;
  - a background job analyses every image, video and audio file for dimensions, duration, codecs
    and a SHA-256 checksum.
- **Jobs:** a durable Postgres-backed queue with retries, backoff, cancellation and crash
  recovery, run by a separate worker process. The Jobs page shows progress and lets you cancel or
  retry.
- **Cost tracking foundation:** a usage ledger for every external API call and a price table. No
  prices are invented: costs are provider-reported, computed from published prices, or shown as
  unknown.
- **Settings:** your profile, the status of each provider capability, the price table and the
  runtime environment.

## Prerequisites

| Tool | Version | Used for |
|---|---|---|
| Node.js | 22 or newer | the web app and the worker |
| pnpm | 10 (`corepack enable` provides it) | installing and running everything |
| Docker | a recent version | the local Supabase stack (Postgres, Auth, Storage) |
| FFmpeg | `ffmpeg` and `ffprobe` on PATH | media analysis in the worker, and the test fixtures |

On macOS run `brew install ffmpeg`; on Debian or Ubuntu, `sudo apt install ffmpeg`.

## Setup

```bash
corepack enable
pnpm install

# 1. Start local Supabase. This applies the migrations; the first run downloads Docker images.
pnpm db:start

# 2. Create your local config.
cp .env.example .env.local
pnpm exec supabase status   # prints the local API URL and keys
```

Fill in the three Supabase values in `.env.local` from that output:

| `.env.local` | from `supabase status` |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | API URL (`http://127.0.0.1:54321`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable key (`sb_publishable_…`) |
| `SUPABASE_SECRET_KEY` | secret key (`sb_secret_…`). Server and worker only; never expose it. |

Everything else can stay blank for Milestone 1.

```bash
# 3. Run the web app and the worker, in two terminals.
pnpm dev       # http://localhost:3000
pnpm worker    # processes background jobs
```

Open http://localhost:3000/signup and create an account. Email confirmation is off in the local
stack, so you're signed in straight away. Local Supabase Studio is at http://127.0.0.1:54323.

## Scripts

| Script | What it does |
|---|---|
| `pnpm dev` | Start the web app with hot reload. |
| `pnpm build` / `pnpm start` | Build the production bundle, or serve it. |
| `pnpm worker` | Start the background worker. `pnpm worker:dev` restarts on changes. |
| `pnpm db:start` / `pnpm db:stop` | Start or stop local Supabase. |
| `pnpm db:reset` | Rebuild the local database from the migrations. **Deletes local data.** |
| `pnpm db:types` | Regenerate the TypeScript database types after a schema change. |
| `pnpm lint` / `pnpm typecheck` | Run ESLint, or check types. |
| `pnpm test` | Run the unit tests. |
| `pnpm test:db` | Run the database and worker tests (needs local Supabase and FFmpeg). |
| `pnpm test:all` | Run the unit and database tests. |
| `pnpm test:e2e` | Run the browser smoke test against a running app and worker. |

## Tests

```bash
pnpm test        # unit tests, no services needed
pnpm test:db     # needs `pnpm db:start`; stop any running `pnpm worker` first
```

- `pnpm test:db` checks row-level security, privileges, the queue functions and the worker. The
  worker tests use real Storage and ffprobe.
- A running `pnpm worker` would pick up the test jobs, so stop it before this run.
- The tests create and delete their own users.

The e2e smoke test drives Chromium through sign-up, creating a project and an episode, uploading,
waiting for the worker's analysis, and visiting every page:

```bash
pnpm exec playwright install chromium   # once per machine
pnpm build && pnpm start                # terminal 1
pnpm worker                             # terminal 2
pnpm test:e2e                           # terminal 3; SMOKE_SCREENSHOTS=<dir> saves screenshots
```

The smoke test creates a throwaway account in your local database each time it runs.

## Configuration and API credentials

All variables are documented in [`.env.example`](.env.example). Keys are only ever read on the
server and by the worker.

| Credential | Needed for | When |
|---|---|---|
| Supabase URL, publishable key, secret key | everything | now (the local stack provides them) |
| `ANTHROPIC_API_KEY` (with `LLM_PROVIDER=anthropic`) | story, script and storyboard generation | Milestone 2 |
| An image provider key | character references and scene images | Milestone 3 (provider not chosen yet) |
| An image-to-video provider key | scene animation | Milestone 4 (provider not chosen yet) |
| `ELEVENLABS_API_KEY` (with `VOICE_PROVIDER` / `AUDIO_PROVIDER=elevenlabs`) | narration, voices, sound effects | Milestone 4 |

**No credentials beyond Supabase are needed for Milestone 1.** Nothing in the app can spend
credits yet. When paid generation arrives, every paid batch shows a cost estimate and waits for
your approval.

## Project structure

```
src/app          routes (studio pages, auth, /auth/confirm)
src/components   design system (ui/), app shell (layout/), feature components
src/server       server-only: Supabase clients, requireUser(), domain services
src/pipeline     job registry and idempotency keys
src/providers    provider interfaces, registry, cost estimation and usage ledger
src/shared       client-safe domain vocabulary, schemas, formatting, database types
worker/          background worker: runner, job handlers, media analysis
supabase/        migrations and local stack configuration
tests/           unit/, db/ and e2e/
docs/            architecture, database, providers, pipeline, decisions, checklist
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md): how the system fits together.
- [Database](docs/DATABASE.md): schema, security rules and how to change them.
- [Providers](docs/PROVIDERS.md): AI provider interfaces, costs and adding prices.
- [Pipeline](docs/PIPELINE.md): production stages, cost approval, job queue and worker.
- [Decisions](docs/decisions/): architecture decision records.
- [Checklist](docs/CHECKLIST.md): progress, known gaps and the roadmap.
- [CLAUDE.md](CLAUDE.md): conventions for working on the code with Claude Code.

## Deployment

StoryForge AI is not deployed anywhere. Production needs four things:

1. a hosted Supabase project with the migrations applied;
2. the web app on a Node host;
3. the worker as a supervised long-running process with FFmpeg;
4. the steps in the
   [pre-production checklist](docs/CHECKLIST.md#before-any-production-deployment).
