# 0001: Application stack

- **Status:** accepted
- **Date:** 2026-12-05
- **Milestone:** 1

## Context

StoryForge AI needs a polished web UI, multi-user data that stays private, file storage for
large media, background processing for slow and paid work, and later programmatic video rendering.
The brief proposed Next.js, React, TypeScript, Tailwind, Framer Motion (or an equivalent), a
component system such as shadcn/ui, Supabase, the Claude API, ElevenLabs, Remotion and FFmpeg. It
allowed a different choice only where one is demonstrably better. One person develops the app with
Claude Code, so a single language and as little infrastructure as possible matter.

## Decision

| Concern | Choice |
|---|---|
| Web framework | **Next.js 16** (App Router, React Server Components, Server Actions, Cache Components), Node runtime |
| Language | **TypeScript** in strict mode, everywhere: UI, server, worker and tests |
| Database, auth, storage | **Supabase**: Postgres 17 with RLS, email and password Auth, and a private Storage bucket |
| Data access | **supabase-js** with types generated from the schema, which is written as **SQL migrations**. No ORM. |
| Background work | A **separate worker process** (`pnpm worker`, run with tsx), backed by a Postgres job queue ([ADR 0002](0002-postgres-job-queue.md)) |
| Styling and components | **Tailwind CSS v4** with an own token-based design system. Primitives follow the shadcn/ui pattern (CVA variants, `cn`, `Slot`) and use native elements where they suffice, such as the Popover API for menus. |
| Animation | **motion** (the successor to Framer Motion) |
| Validation | **zod v4** at every boundary |
| Logging | **pino**, structured JSON |
| Tests | **vitest** (unit and database projects) and **Playwright** (e2e) |
| Video (Milestone 5) | **Remotion** for composition and preview, **FFmpeg** for probing, transcoding and muxing |

## Rationale

- **One codebase.** With Server Components and Server Actions the UI and its server logic share
  types and validation, without a separate API service. The worker imports the same modules: job
  registry, schemas and provider interfaces.
- **RLS as the security model.** User data is isolated in the database itself, so a bug in one
  query can't leak another user's rows. Writing the schema in SQL keeps policies, triggers and
  functions next to the tables they protect. An ORM would add a second schema definition and
  usually connects with a privileged role that bypasses RLS.
- **A worker instead of request-time work.** Generation and rendering take minutes, need FFmpeg
  (and Chromium for Remotion), and must survive restarts. Request handlers only enqueue.
- **An own design system.** The brief asks for a cinematic, non-generic interface. A small set of
  primitives on design tokens gives full control over the look and keeps the dependency surface
  small, while following the shadcn/ui conventions familiar to contributors.

## Consequences

- Local development needs Docker (for the Supabase stack) and FFmpeg (for the worker).
- Schema changes are SQL migrations followed by `pnpm db:types`. The rules are in
  [DATABASE.md](../DATABASE.md).
- Next.js 16 is newer than most reference material. The repo pins its version and points
  contributors to the bundled docs in `node_modules/next/dist/docs/`.
- Production needs two deployables: the web app on any Node host, and the worker on a host with
  FFmpeg (plus Chromium from Milestone 5).
- **Revisit** the component approach when a widget needs focus management that native elements
  don't provide, such as a dialog with a focus trap or a combobox. Adopt Radix-based shadcn/ui
  components for it rather than hand-rolling one.
- **Licensing:** Remotion has its own license. It is free for individuals and small teams, and
  larger companies need a paid company license. Check the current terms before Milestone 5 ships
  anything.

## Alternatives considered

- **A separate backend (NestJS, FastAPI).** It would add a second deployable and an API contract
  to maintain, with no capability Next.js plus a worker lacks for this workload.
- **Prisma or Drizzle on Postgres.** Good tools, but RLS policies, triggers and SQL functions
  would still need SQL, and app queries would run outside RLS unless every connection set the
  user's claims. supabase-js gets RLS by default through the user's session.
- **Serverless functions or Route Handlers for generation.** Execution time limits and missing
  system binaries (FFmpeg, Chromium) rule them out for rendering. They also make retries and
  leases harder to reason about.
