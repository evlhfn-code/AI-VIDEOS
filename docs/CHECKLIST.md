# Development checklist

This is the persistent record of what is built, what comes next and what is known to be missing.
Update it in the same commit as the work.

**Legend:** `[x]` done · `[ ]` to do · **Last updated:** 2026-12-05, end of Milestone 1.

## Milestone 1: Foundation (complete)

### Application setup

- [x] Next.js 16 (App Router, Cache Components, partial prefetching), React 19, TypeScript strict,
      ESLint and pnpm
- [x] A zod environment schema shared by the web app and the worker. `.env.example` documents
      every variable, and blank values count as unset.
- [x] Security headers on every route (frame denial, nosniff, referrer policy, permissions policy,
      COOP); no `X-Powered-By`
- [x] Structured JSON logging (pino) in both processes, with secret-field redaction
- [x] Documentation:
  - [x] `CLAUDE.md` and the README
  - [x] [Architecture](ARCHITECTURE.md), [Database](DATABASE.md), [Providers](PROVIDERS.md)
        and [Pipeline](PIPELINE.md)
  - [x] ADRs [0001](decisions/0001-stack.md) and [0002](decisions/0002-postgres-job-queue.md)

### Design system

- [x] Design tokens in `src/app/globals.css`:
  - ink surfaces, the ember accent and the arc secondary colour;
  - status colours and data-visualisation colours;
  - the type scale and motion easing.
- [x] Primitives: button, badge, panel, form controls, choice cards, action button, slot and the
      feedback components (alerts, empty states, skeletons, progress bar)
- [x] The app shell:
  - sidebar, top bar and page headers;
  - an account menu on the native Popover API;
  - a CSS page-entry animation that respects reduced motion.
- [x] Server-rendered charts: daily bars with a table fallback, and status distributions with a
      list legend
- [x] Streaming loading skeletons (`aria-busy`), an error boundary for the studio, and a not-found
      page

### Database

- [x] The foundation migration: `profiles`, `universes`, `projects`, `episodes`,
      `pipeline_stages`, `assets`, `jobs`, `provider_pricing` and `api_usage`
- [x] RLS on every table, per-column update grants, and an owner-consistency trigger that also
      binds the service role
- [x] Read-model views (`security_invoker`): episode progress, workspace stats, status counts and
      daily usage
- [x] A private `assets` bucket with per-owner paths and storage policies
- [x] Privilege invariants checked for every table, view and function

### Authentication

- [x] Email and password sign-up, sign-in and sign-out, as Server Actions
- [x] The proxy refreshes the session and redirects; `requireUser()` runs in every page and action
- [x] `/auth/confirm` handles email links in both forms: `token_hash` and a PKCE `code`
- [x] Open-redirect-safe `next` parameter

### Dashboard

- [x] KPI tiles: active projects, episodes, assets, and known spend over 30 days
- [x] Active productions, plus status distributions for pipeline stages and jobs
- [x] Spend and provider usage over 30 days: daily bars, unknown-cost calls and the share that is
      estimated
- [x] Recently updated projects, latest uploads, failed jobs and recently completed episodes
- [x] A first-run welcome with quick start

### Project management

- [x] Create, edit, archive and restore projects: concept, logline, genre, tone, target duration
      and budget
- [x] Episodes with automatic numbering. Each episode gets its 17 pipeline stages, and its page
      shows them grouped by phase, with gates, paid markers and milestones.
- [x] The project page: episodes with progress, the project's asset library and a spend panel

### Asset organisation

- [x] Uploads go straight from the browser to Storage through signed URLs (up to 500 MiB), with a
      MIME allow-list. The server reads size and type back from Storage.
- [x] The asset library: filter by kind, project, title search and tag
- [x] The asset page:
  - a preview, the details and the analysed media details;
  - edit the title, tags and project;
  - delete, and analyse again.
- [x] Media analysis (`asset.probe`): rotation-aware dimensions, duration, codecs, frame rate and
      SHA-256
- [x] The asset library and asset page refresh themselves while an analysis is queued or running

### Background jobs and providers

- [x] The Postgres job queue:
  - claims with a lease and heartbeats;
  - attempt fencing, exponential backoff and stale-lease recovery;
  - idempotency keys, cancellation and retry.
- [x] The worker: concurrency, graceful shutdown, an ffprobe check at start-up and polling with
      backoff
- [x] The Jobs page: status filters, progress, cancel and retry, links to the asset, and auto-refresh
      while work is active
- [x] Provider interfaces with capability declarations for LLM, image, video, voice and audio
- [x] The provider registry reports each capability's mode honestly
- [x] Mock providers are refused in production unless explicitly allowed
- [x] Cost estimation and the usage ledger (`recordUsage`). The Settings page shows a price table;
      no prices are seeded.

### Tests

- [x] Unit tests (vitest): schemas, formatting, storage paths, the domain↔enum sync, the provider
      registry and cost estimation, the usage aggregates, the job registry, retry classification
      and ffprobe parsing
- [x] Database tests against local Supabase: RLS, privileges, queue semantics and the worker end
      to end, with real Storage and ffprobe
- [x] An e2e smoke test (Playwright):
  1. sign up;
  2. create a project and an episode;
  3. upload media and wait for the worker's analysis;
  4. check the jobs page and every studio page;
  5. sign out.

## Known gaps and technical debt

These are deliberate omissions or limits in what is built.

- [ ] **Budgets are not enforced.** The project spend panel compares *30-day* known spend with the
      budget. Milestone 4 enforces budgets at cost approval, against all-time spend plus committed
      estimates.
- [ ] **Prices can only be managed with SQL.** There is no admin UI
      ([PROVIDERS.md](PROVIDERS.md#adding-prices)).
- [ ] **Polling instead of Realtime.** The Jobs and asset pages refresh on a timer while work is
      active. Move them to Supabase Realtime.
- [ ] **Uploads are not resumable.** Each upload is a single request, so a dropped connection
      restarts it. Use resumable (TUS) uploads for large files.
- [ ] **Orphaned files.** Three cases leave a Storage object without an asset row:
  - an upload that is never finalised;
  - a failed file removal after an asset is deleted;
  - a database cascade.

  Add a periodic cleanup job.
- [ ] **No previews for browser-unfriendly codecs.** Videos in codecs Chromium can't decode (for
      example MPEG-4 Part 2 or HEVC) show no preview. Add an H.264 proxy and a poster frame
      (Milestone 3 or 5).
- [ ] **No pagination.** The asset library shows the latest 120 assets and the Jobs page the latest
      100 jobs.
- [ ] **Generic titles.** Dynamic pages use static titles ("Project", "Episode", "Asset"); use
      `generateMetadata` for record names.
- [ ] **No deletion in the UI.** Projects can be archived but not deleted, and there is no account
      deletion. Both need confirmation flows, because they delete user data.
- [ ] **No error monitoring.** The brief lists it under development quality. It needs a service
      choice and a DSN; structured logs exist today.
- [ ] **No app-level rate limits** on Server Actions. Supabase Auth's own limits cover the auth
      endpoints.
- [ ] **Worker disk use.** The worker downloads each file to a temporary directory, so a worker
      needs free disk of about `WORKER_CONCURRENCY` × the largest file (at most 500 MiB).
- [ ] **Stage order.** `quality_control` (Milestone 6) comes before `final_render` and `export`
      (Milestone 5). Milestone 5 must run basic checks in that stage until automated QC exists
      ([PIPELINE.md](PIPELINE.md#stages)).

## Before any production deployment

Ask the user before deploying anything publicly.

- [ ] Create a hosted Supabase project and apply the migrations. Set its Site URL and redirect
      URLs.
- [ ] Change the auth email templates to link to
      `<site>/auth/confirm?token_hash={{ .TokenHash }}&type=<type>`, so links work in any browser.
- [ ] Add a nonce-based Content-Security-Policy, allowing the Supabase Storage origin for media.
- [ ] Set production env vars: `SITE_URL`, keep `ALLOW_MOCK_PROVIDERS=false`, use real provider
      keys only.
- [ ] Run the worker as a supervised long-running process with FFmpeg (plus Chromium from
      Milestone 5), and restart it on failure.
- [ ] Set up error monitoring and log shipping.
- [ ] Turn on database backups or point-in-time recovery, and review Supabase Auth rate limits.
- [ ] Check Remotion's license terms for the deploying organisation (see
      [ADR 0001](decisions/0001-stack.md)).

## Milestone 2: Story engine

- [ ] Claude LLM adapter:
  - `generateText` and `generateObject` with zod-validated output;
  - usage reported per billed token category;
  - `ProviderError` mapping and one approved live test.
- [ ] A mock LLM adapter for development: deterministic output, flagged as mock
- [ ] The stage orchestrator: advance stages, enqueue stage jobs and park episodes at approval
      gates
- [ ] Story Studio:
  - concepts and alternative premises, episode outlines and full scripts;
  - section rewrites, duration, tone and genre changes;
  - hooks, cliffhangers and dialogue;
  - pacing, retention and narration-duration analysis.
- [ ] Universe Manager, with every universe field the brief lists (history, geography,
      kingdoms, cities, factions, organisations, power systems and limits, social hierarchy,
      relationships, events, chronology, locations, rules)
- [ ] Character Studio: the full character profile (appearance details, voice, abilities,
      weaknesses, backstory, relationships, development)
- [ ] Story persistence: `lore_entries`, `characters`, `character_relationships` and versioned
      `scripts`
- [ ] A continuity system that checks new episodes and scripts against established lore
- [ ] Cost estimates and approvals for LLM stages, or a documented decision that keeps small LLM
      calls under a per-project allowance; ask the user first
- [ ] Six custom Claude Code skills in `.claude/skills/`: `story-architect`, `viral-scriptwriter`,
      `character-designer`, `cinematic-director`, `ai-video-prompter` and `continuity-checker`.
      Each `SKILL.md` covers responsibilities, inputs, outputs and quality standards, with shared
      references and no conflicting duplicates.

## Milestone 3: Storyboard and images

- [ ] Choose an image provider that supports reference images; record the choice in an ADR
      (provider, pricing and capabilities)
- [ ] The image adapter, a mock adapter and capability detection
- [ ] Storyboard Studio:
  - scenes with every field the brief lists;
  - edit, reorder and regenerate single scenes;
  - adjust duration and approve.
- [ ] Character reference sheets: multiple views, expressions and outfits. Approved references are
      reused and never regenerated from scratch.
- [ ] Image generation:
  - text-to-image, reference-image generation and scene variations;
  - selection, regeneration and history;
  - generation metadata, prompts and provider info stored on assets.
- [ ] Asset approval: pointers move to approved assets, and approved assets are never overwritten
- [ ] Prompt management

## Milestone 4: Audio and video generation

- [ ] `cost_approvals`: estimate, asset count and decision. Cancellation and budget enforcement.
      Optional generation limits.
- [ ] Per-provider rate limiting and concurrency budgets
- [ ] Choose an image-to-video provider (ADR), then build its adapter and a mock: asynchronous
      submit and poll, reference images, duration, aspect ratio and motion intensity where
      supported
- [ ] ElevenLabs adapter: voices, narration, character voices, emotion, speed, pronunciation and
      word timestamps. One approved live test.
- [ ] Voice Studio: per-universe voice configuration and per-character voice profiles
- [ ] Sound Design Studio: music, ambience, effects, levels and sync. Respect licensing and usage
      terms.
- [ ] Generation tracking and history, retrying failures, and replacing single clips

## Milestone 5: Video editing

- [ ] Remotion compositions, and a browser preview with `@remotion/player`
- [ ] A timeline editor: scenes, reordering and audio tracks
- [ ] Word-level animated captions with subtitle styling
- [ ] Narration sync, transitions, zoom and camera effects, colour grading, cropping and aspect
      ratio
- [ ] Rendering in the worker: 1080×1920, H.264, 30 fps by default and optionally 60 fps. Progress
      and error recovery.
- [ ] Export Studio:
  - preview, render, progress and download;
  - resolutions and frame rates;
  - project versions and re-rendering.
- [ ] Basic checks in the `quality_control` stage (see the known gaps)

## Milestone 6: Automation

- [ ] End-to-end orchestration: resumable runs from the first stage that isn't complete, and
      failure recovery
- [ ] Custom commands in `.claude/commands/`: `/produce-episode`, `/create-universe`,
      `/create-character`, `/write-episode`, `/create-storyboard`, `/check-continuity`,
      `/optimize-script` and `/render-episode`. The application must not depend on them.
- [ ] Automated QC:
  - missing scenes, assets, narration or subtitles;
  - wrong aspect ratio or scene order, and incomplete renders;
  - corrupted media, audio sync errors and excessive silence;
  - character and lore inconsistencies.

  Each run produces a production report, followed by a manual review before export.
- [ ] End-to-end tests of a full production with mock providers
