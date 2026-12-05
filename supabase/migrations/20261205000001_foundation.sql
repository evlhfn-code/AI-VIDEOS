-- StoryForge AI — Milestone 1 foundation schema.
--
-- Conventions (see docs/DATABASE.md):
--   * every user-owned table has owner_id uuid and RLS restricting rows to it
--   * a row may only reference rows with the same owner (enforce_owner_consistency trigger),
--     so even service-role code cannot link data across users by mistake
--   * end users may only change the columns they are explicitly granted; server-managed state
--     (job state, pipeline stages, asset processing results, the usage ledger) is written by the
--     server or worker with the service role
--   * money is stored as integer micro-USD (1 USD = 1_000_000) in *_usd_micros columns
--   * every function pins search_path

-- ─────────────────────────────────────────────────────────────────────────────
-- Hardening: nothing in this schema is for anonymous callers. Supabase's default privileges grant
-- new tables and functions to `anon`; stop that for everything created from here on. (EXECUTE for
-- PUBLIC is a global PostgreSQL default that cannot be revoked per schema; the end of this file
-- revokes it function by function.)
-- ─────────────────────────────────────────────────────────────────────────────

alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on functions from anon;

-- ─────────────────────────────────────────────────────────────────────────────
-- Enums
-- ─────────────────────────────────────────────────────────────────────────────

create type public.genre as enum (
  'overpowered_protagonist', 'fantasy', 'dark_fantasy', 'supernatural', 'revenge',
  'reincarnation', 'psychological_horror', 'mystery', 'science_fiction', 'action', 'comedy'
);

create type public.project_status as enum ('active', 'archived');

create type public.episode_status as enum (
  'draft', 'in_production', 'awaiting_approval', 'completed', 'failed', 'archived'
);

create type public.pipeline_stage_key as enum (
  'concept', 'story_development', 'script_generation', 'script_approval',
  'character_generation', 'character_approval', 'storyboarding', 'storyboard_approval',
  'image_generation', 'image_approval', 'video_generation', 'voice_generation',
  'sound_design', 'video_assembly', 'quality_control', 'final_render', 'export'
);

create type public.stage_status as enum (
  'pending', 'queued', 'processing', 'awaiting_approval', 'completed', 'failed', 'cancelled'
);

create type public.job_status as enum ('queued', 'processing', 'completed', 'failed', 'cancelled');

create type public.asset_kind as enum ('image', 'video', 'audio', 'document', 'other');

create type public.asset_role as enum (
  'upload', 'character_reference', 'environment_reference', 'scene_image', 'scene_clip',
  'narration', 'dialogue', 'sfx', 'music', 'ambience', 'subtitles', 'final_render',
  'thumbnail', 'other'
);

create type public.asset_status as enum ('pending', 'ready', 'approved', 'rejected', 'archived', 'failed');

create type public.asset_source as enum ('upload', 'generated', 'render');

create type public.cost_source as enum ('provider_reported', 'price_table_estimate', 'unknown', 'mock');

-- ─────────────────────────────────────────────────────────────────────────────
-- Shared triggers
-- ─────────────────────────────────────────────────────────────────────────────

create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Rejects rows that reference another user's universe, project, episode, stage, asset or job,
-- and rejects changes of owner_id. Runs for every writer, including the service role. On UPDATE
-- only changed references are checked, so cascading `set null` actions never trip it.
create function public.enforce_owner_consistency() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  v_owner uuid := (v_new ->> 'owner_id')::uuid;
  v_ref record;
  v_ok boolean;
begin
  if tg_op = 'UPDATE' and (v_old ->> 'owner_id') is distinct from (v_new ->> 'owner_id') then
    raise exception 'owner_id cannot be changed' using errcode = '42501';
  end if;

  for v_ref in
    select * from (values
      ('universe_id', 'universes'),
      ('project_id', 'projects'),
      ('episode_id', 'episodes'),
      ('stage_id', 'pipeline_stages'),
      ('cover_asset_id', 'assets'),
      ('job_id', 'jobs')
    ) as r(col, tbl)
  loop
    continue when not (v_new ? v_ref.col) or (v_new ->> v_ref.col) is null;
    continue when v_old is not null and (v_old -> v_ref.col) is not distinct from (v_new -> v_ref.col);
    execute format('select exists (select 1 from public.%I where id = $1 and owner_id = $2)', v_ref.tbl)
      into v_ok using (v_new ->> v_ref.col)::uuid, v_owner;
    if not v_ok then
      raise exception '% % does not belong to the owner of this row', v_ref.col, v_new ->> v_ref.col
        using errcode = '42501';
    end if;
  end loop;
  return new;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- profiles
-- ─────────────────────────────────────────────────────────────────────────────

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  default_budget_usd_micros bigint check (default_budget_usd_micros >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Must never fail: a failure here would block sign-up entirely.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1))), ''), 80)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ─────────────────────────────────────────────────────────────────────────────
-- universes (core columns; lore, characters and relationships arrive in Milestone 2)
-- ─────────────────────────────────────────────────────────────────────────────

create table public.universes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  logline text check (char_length(logline) <= 300),
  description text,
  genre public.genre,
  tone text check (char_length(tone) <= 120),
  visual_style text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index universes_owner_idx on public.universes (owner_id, updated_at desc);
create trigger universes_updated_at before update on public.universes
  for each row execute function public.set_updated_at();
create trigger universes_owner_consistency before insert or update on public.universes
  for each row execute function public.enforce_owner_consistency();

-- ─────────────────────────────────────────────────────────────────────────────
-- projects
-- ─────────────────────────────────────────────────────────────────────────────

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  universe_id uuid references public.universes (id) on delete set null,
  title text not null check (char_length(title) between 1 and 120),
  concept text not null default '' check (char_length(concept) <= 2000),
  logline text check (char_length(logline) <= 300),
  genre public.genre not null default 'overpowered_protagonist',
  tone text check (char_length(tone) <= 120),
  target_duration_s smallint not null default 60 check (target_duration_s in (30, 45, 60, 90)),
  status public.project_status not null default 'active',
  budget_usd_micros bigint check (budget_usd_micros >= 0),
  cover_asset_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index projects_owner_idx on public.projects (owner_id, status, updated_at desc);
create index projects_universe_idx on public.projects (universe_id);
create trigger projects_updated_at before update on public.projects
  for each row execute function public.set_updated_at();
create trigger projects_owner_consistency before insert or update on public.projects
  for each row execute function public.enforce_owner_consistency();

-- ─────────────────────────────────────────────────────────────────────────────
-- episodes
-- ─────────────────────────────────────────────────────────────────────────────

create table public.episodes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  number integer not null check (number > 0),
  title text not null check (char_length(title) between 1 and 160),
  synopsis text check (char_length(synopsis) <= 2000),
  status public.episode_status not null default 'draft',
  current_stage public.pipeline_stage_key,
  target_duration_s smallint not null default 60 check (target_duration_s in (30, 45, 60, 90)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, number)
);

create index episodes_owner_idx on public.episodes (owner_id, status, updated_at desc);
create index episodes_project_idx on public.episodes (project_id, number);
create trigger episodes_updated_at before update on public.episodes
  for each row execute function public.set_updated_at();
create trigger episodes_owner_consistency before insert or update on public.episodes
  for each row execute function public.enforce_owner_consistency();

-- Assign the next episode number when none is given. The project row lock serialises
-- concurrent inserts into the same project.
create function public.assign_episode_number() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.number is null then
    perform 1 from public.projects where id = new.project_id for update;
    select coalesce(max(e.number), 0) + 1 into new.number
    from public.episodes e where e.project_id = new.project_id;
  end if;
  return new;
end;
$$;

create trigger episodes_assign_number before insert on public.episodes
  for each row execute function public.assign_episode_number();

-- ─────────────────────────────────────────────────────────────────────────────
-- pipeline_stages — one row per stage per episode, created with the episode
-- ─────────────────────────────────────────────────────────────────────────────

create table public.pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  episode_id uuid not null references public.episodes (id) on delete cascade,
  stage public.pipeline_stage_key not null,
  position smallint not null,
  status public.stage_status not null default 'pending',
  requires_approval boolean not null default false,
  attempts integer not null default 0,
  started_at timestamptz,
  completed_at timestamptz,
  error text,
  output jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (episode_id, stage)
);

create index pipeline_stages_owner_status_idx on public.pipeline_stages (owner_id, status);
create trigger pipeline_stages_updated_at before update on public.pipeline_stages
  for each row execute function public.set_updated_at();
create trigger pipeline_stages_owner_consistency before insert or update on public.pipeline_stages
  for each row execute function public.enforce_owner_consistency();

create function public.create_pipeline_stages() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.pipeline_stages (owner_id, episode_id, stage, position, requires_approval)
  select new.owner_id, new.id, s.stage, s.ord::smallint,
         s.stage in ('script_approval', 'character_approval', 'storyboard_approval', 'image_approval')
  from unnest(enum_range(null::public.pipeline_stage_key)) with ordinality as s(stage, ord);
  return new;
end;
$$;

create trigger episodes_create_stages after insert on public.episodes
  for each row execute function public.create_pipeline_stages();

-- ─────────────────────────────────────────────────────────────────────────────
-- assets — registry for every stored file
-- ─────────────────────────────────────────────────────────────────────────────

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  episode_id uuid references public.episodes (id) on delete set null,
  kind public.asset_kind not null,
  role public.asset_role not null default 'upload',
  source public.asset_source not null default 'upload',
  status public.asset_status not null default 'ready',
  title text not null check (char_length(title) between 1 and 200),
  storage_bucket text not null default 'assets',
  storage_path text not null check (char_length(storage_path) <= 512),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  width integer check (width > 0),
  height integer check (height > 0),
  duration_ms integer check (duration_ms >= 0),
  checksum_sha256 text check (checksum_sha256 ~ '^[0-9a-f]{64}$'),
  provider text,
  model text,
  prompt text,
  job_id uuid,
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (storage_bucket, storage_path)
);

create index assets_owner_recent_idx on public.assets (owner_id, created_at desc);
create index assets_project_idx on public.assets (project_id, created_at desc);
create index assets_episode_idx on public.assets (episode_id);
create index assets_tags_idx on public.assets using gin (tags);
create trigger assets_updated_at before update on public.assets
  for each row execute function public.set_updated_at();

alter table public.projects
  add constraint projects_cover_asset_fk foreign key (cover_asset_id)
  references public.assets (id) on delete set null;

-- ─────────────────────────────────────────────────────────────────────────────
-- jobs — Postgres-backed work queue (see docs/PIPELINE.md)
--
-- Jobs are server-managed: only the service role creates or changes them. End users read their
-- own jobs. This keeps every job behind server-side validation (and, for paid work, behind a cost
-- approval) — a user's token cannot enqueue work directly through the API.
-- ─────────────────────────────────────────────────────────────────────────────

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  payload jsonb not null default '{}'::jsonb,
  status public.job_status not null default 'queued',
  priority smallint not null default 0,
  attempts integer not null default 0,
  max_attempts integer not null default 5 check (max_attempts between 1 and 20),
  run_at timestamptz not null default now(),
  locked_by text,
  locked_at timestamptz,
  lease_expires_at timestamptz,
  idempotency_key text check (char_length(idempotency_key) <= 200),
  progress smallint not null default 0 check (progress between 0 and 100),
  progress_message text check (char_length(progress_message) <= 500),
  result jsonb,
  last_error text,
  project_id uuid references public.projects (id) on delete set null,
  episode_id uuid references public.episodes (id) on delete set null,
  stage_id uuid references public.pipeline_stages (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (owner_id, idempotency_key)
);

create index jobs_claim_idx on public.jobs (priority desc, run_at) where status = 'queued';
create index jobs_lease_idx on public.jobs (lease_expires_at) where status = 'processing';
create index jobs_owner_idx on public.jobs (owner_id, status, created_at desc);
create trigger jobs_updated_at before update on public.jobs
  for each row execute function public.set_updated_at();
create trigger jobs_owner_consistency before insert or update on public.jobs
  for each row execute function public.enforce_owner_consistency();

alter table public.assets
  add constraint assets_job_fk foreign key (job_id) references public.jobs (id) on delete set null;

create trigger assets_owner_consistency before insert or update on public.assets
  for each row execute function public.enforce_owner_consistency();

-- Exponential backoff shared by fail_job and requeue_stale_jobs: 10s, 20s, 40s … capped at 1h.
create function public.job_backoff(p_attempts integer) returns interval
language sql immutable set search_path = '' as $$
  select make_interval(secs => least(10 * power(2, greatest(p_attempts - 1, 0)), 3600));
$$;

-- Enqueue a job for a user. Re-enqueueing with an existing idempotency key returns the existing
-- job unchanged, whatever its status (duplicate-job prevention; a failed job is retried
-- explicitly with retry_job, never implicitly).
create function public.enqueue_job(
  p_owner_id uuid,
  p_type text,
  p_payload jsonb default '{}'::jsonb,
  p_idempotency_key text default null,
  p_project_id uuid default null,
  p_episode_id uuid default null,
  p_stage_id uuid default null,
  p_priority smallint default 0,
  p_max_attempts integer default 5,
  p_run_at timestamptz default now()
) returns public.jobs
language plpgsql security invoker set search_path = '' as $$
declare
  v_job public.jobs;
begin
  if p_owner_id is null then
    raise exception 'p_owner_id is required' using errcode = '22004';
  end if;

  insert into public.jobs (owner_id, type, payload, idempotency_key, project_id, episode_id, stage_id,
                           priority, max_attempts, run_at)
  values (p_owner_id, p_type, p_payload, p_idempotency_key, p_project_id, p_episode_id, p_stage_id,
          p_priority, p_max_attempts, p_run_at)
  on conflict (owner_id, idempotency_key) do nothing
  returning * into v_job;

  if v_job.id is null then
    select * into v_job from public.jobs
    where owner_id = p_owner_id and idempotency_key = p_idempotency_key;
    if v_job.type <> p_type then
      raise exception 'idempotency key % is already used by a % job', p_idempotency_key, v_job.type
        using errcode = '23505';
    end if;
  end if;
  return v_job;
end;
$$;

-- Cancel a queued or running job on behalf of its owner. A running worker sees the cancellation
-- on its next heartbeat and stops.
create function public.cancel_job(p_job_id uuid, p_owner_id uuid) returns public.jobs
language plpgsql security invoker set search_path = '' as $$
declare
  v_job public.jobs;
begin
  update public.jobs
     set status = 'cancelled', completed_at = now(), locked_by = null, lease_expires_at = null
   where id = p_job_id and owner_id = p_owner_id and status in ('queued', 'processing')
  returning * into v_job;
  if v_job.id is null then
    raise exception 'job % not found or not cancellable', p_job_id using errcode = 'P0002';
  end if;
  return v_job;
end;
$$;

-- Put a failed or cancelled job back on the queue with a fresh attempt budget. The server checks
-- cost approval for paid job types before calling this.
create function public.retry_job(p_job_id uuid, p_owner_id uuid) returns public.jobs
language plpgsql security invoker set search_path = '' as $$
declare
  v_job public.jobs;
begin
  update public.jobs
     set status = 'queued', attempts = 0, run_at = now(), last_error = null,
         completed_at = null, progress = 0, progress_message = null, result = null
   where id = p_job_id and owner_id = p_owner_id and status in ('failed', 'cancelled')
  returning * into v_job;
  if v_job.id is null then
    raise exception 'job % not found or not retryable', p_job_id using errcode = 'P0002';
  end if;
  return v_job;
end;
$$;

-- Worker: claim up to p_limit runnable jobs of the given types and take a lease on them. Each
-- claim increments `attempts`; the worker passes that number back as a fencing token, so a worker
-- whose lease expired can never complete or fail a newer attempt of the same job.
create function public.claim_jobs(
  p_worker text,
  p_types text[],
  p_limit integer default 1,
  p_lease_seconds integer default 300
) returns setof public.jobs
language plpgsql security invoker set search_path = '' as $$
begin
  return query
  with next_jobs as (
    select id from public.jobs
    where status = 'queued' and run_at <= now() and type = any (p_types)
    order by priority desc, run_at
    limit p_limit
    for update skip locked
  )
  update public.jobs j
     set status = 'processing',
         attempts = j.attempts + 1,
         locked_by = p_worker,
         locked_at = now(),
         lease_expires_at = now() + make_interval(secs => p_lease_seconds)
    from next_jobs
   where j.id = next_jobs.id
  returning j.*;
end;
$$;

-- Worker: extend the lease and report progress. Returns false when this attempt no longer holds
-- the job (cancelled, or lease lost and reclaimed) — the worker must stop.
create function public.heartbeat_job(
  p_job_id uuid,
  p_worker text,
  p_attempt integer,
  p_progress smallint default null,
  p_message text default null,
  p_lease_seconds integer default 300
) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  update public.jobs
     set lease_expires_at = now() + make_interval(secs => p_lease_seconds),
         progress = coalesce(p_progress, progress),
         progress_message = coalesce(left(p_message, 500), progress_message)
   where id = p_job_id and locked_by = p_worker and attempts = p_attempt and status = 'processing';
  return found;
end;
$$;

create function public.complete_job(p_job_id uuid, p_worker text, p_attempt integer, p_result jsonb default null)
returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  update public.jobs
     set status = 'completed', result = p_result, progress = 100, completed_at = now(),
         locked_by = null, lease_expires_at = null, last_error = null
   where id = p_job_id and locked_by = p_worker and attempts = p_attempt and status = 'processing';
  return found;
end;
$$;

-- Worker: record a failure. Retryable failures go back on the queue with exponential backoff
-- until max_attempts is reached. Returns the resulting status, or null if this attempt no longer
-- holds the job.
create function public.fail_job(
  p_job_id uuid,
  p_worker text,
  p_attempt integer,
  p_error text,
  p_retryable boolean default true
) returns public.job_status
language plpgsql security invoker set search_path = '' as $$
declare
  v_status public.job_status;
begin
  update public.jobs
     set status = case when p_retryable and attempts < max_attempts
                       then 'queued'::public.job_status else 'failed'::public.job_status end,
         run_at = case when p_retryable and attempts < max_attempts
                       then now() + public.job_backoff(attempts) else run_at end,
         completed_at = case when p_retryable and attempts < max_attempts then null else now() end,
         last_error = left(p_error, 4000),
         locked_by = null,
         lease_expires_at = null
   where id = p_job_id and locked_by = p_worker and attempts = p_attempt and status = 'processing'
  returning status into v_status;
  return v_status;
end;
$$;

-- Worker: recover jobs whose lease expired (worker crashed, was killed, or stalled). Counts as a
-- failed attempt, with the same backoff as fail_job.
create function public.requeue_stale_jobs() returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_count integer;
begin
  update public.jobs
     set status = case when attempts < max_attempts
                       then 'queued'::public.job_status else 'failed'::public.job_status end,
         run_at = case when attempts < max_attempts then now() + public.job_backoff(attempts) else run_at end,
         completed_at = case when attempts < max_attempts then null else now() end,
         last_error = 'lease expired before the job finished (worker ' || coalesce(locked_by, 'unknown') || ')',
         locked_by = null,
         lease_expires_at = null
   where status = 'processing' and lease_expires_at < now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Queue functions are for the server and worker only.
revoke execute on function public.job_backoff(integer) from public, anon, authenticated;
revoke execute on function public.enqueue_job(uuid, text, jsonb, text, uuid, uuid, uuid, smallint, integer, timestamptz) from public, anon, authenticated;
revoke execute on function public.cancel_job(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.retry_job(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.claim_jobs(text, text[], integer, integer) from public, anon, authenticated;
revoke execute on function public.heartbeat_job(uuid, text, integer, smallint, text, integer) from public, anon, authenticated;
revoke execute on function public.complete_job(uuid, text, integer, jsonb) from public, anon, authenticated;
revoke execute on function public.fail_job(uuid, text, integer, text, boolean) from public, anon, authenticated;
revoke execute on function public.requeue_stale_jobs() from public, anon, authenticated;
grant execute on function public.job_backoff(integer) to service_role;
grant execute on function public.enqueue_job(uuid, text, jsonb, text, uuid, uuid, uuid, smallint, integer, timestamptz) to service_role;
grant execute on function public.cancel_job(uuid, uuid) to service_role;
grant execute on function public.retry_job(uuid, uuid) to service_role;
grant execute on function public.claim_jobs(text, text[], integer, integer) to service_role;
grant execute on function public.heartbeat_job(uuid, text, integer, smallint, text, integer) to service_role;
grant execute on function public.complete_job(uuid, text, integer, jsonb) to service_role;
grant execute on function public.fail_job(uuid, text, integer, text, boolean) to service_role;
grant execute on function public.requeue_stale_jobs() to service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- Cost tracking
-- ─────────────────────────────────────────────────────────────────────────────

-- Unit prices per provider/model/operation. Global (not per user), written by operators only.
-- is_estimate marks figures not taken from the provider's published pricing; source_url says
-- where a figure came from.
create table public.provider_pricing (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  model text not null,
  operation text not null,
  unit text not null,
  usd_micros_per_unit numeric(20, 6) not null check (usd_micros_per_unit >= 0),
  is_estimate boolean not null default true,
  source_url text,
  notes text,
  effective_from date not null default current_date,
  created_at timestamptz not null default now(),
  unique (provider, model, operation, unit, effective_from)
);

-- Append-only ledger: one row per external API call, successful or not.
create table public.api_usage (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  episode_id uuid references public.episodes (id) on delete set null,
  job_id uuid references public.jobs (id) on delete set null,
  provider text not null,
  model text not null,
  operation text not null,
  request_count integer not null default 1 check (request_count >= 0),
  units jsonb not null default '{}'::jsonb,
  credits numeric(20, 4),
  cost_usd_micros bigint check (cost_usd_micros >= 0),
  cost_source public.cost_source not null default 'unknown',
  succeeded boolean not null default true,
  is_mock boolean not null default false,
  error text,
  created_at timestamptz not null default now(),
  check ((cost_source = 'unknown') = (cost_usd_micros is null)),
  check (cost_source <> 'mock' or (is_mock and cost_usd_micros = 0))
);

create index api_usage_owner_recent_idx on public.api_usage (owner_id, created_at desc);
create index api_usage_project_idx on public.api_usage (project_id, created_at desc);
create trigger api_usage_owner_consistency before insert or update on public.api_usage
  for each row execute function public.enforce_owner_consistency();

-- ─────────────────────────────────────────────────────────────────────────────
-- Row-level security
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.profiles enable row level security;
alter table public.universes enable row level security;
alter table public.projects enable row level security;
alter table public.episodes enable row level security;
alter table public.pipeline_stages enable row level security;
alter table public.assets enable row level security;
alter table public.jobs enable row level security;
alter table public.provider_pricing enable row level security;
alter table public.api_usage enable row level security;

-- profiles: own row only (created by trigger, never deleted by the user directly)
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- universes
create policy universes_all on public.universes for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- projects (references to the user's own universe/cover asset are enforced by trigger)
create policy projects_select on public.projects for select to authenticated
  using (owner_id = (select auth.uid()));
create policy projects_insert on public.projects for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy projects_update on public.projects for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy projects_delete on public.projects for delete to authenticated
  using (owner_id = (select auth.uid()));

-- episodes: users create drafts; production status is set by the pipeline
create policy episodes_select on public.episodes for select to authenticated
  using (owner_id = (select auth.uid()));
create policy episodes_insert on public.episodes for insert to authenticated
  with check (owner_id = (select auth.uid()) and status = 'draft' and current_stage is null);
create policy episodes_update on public.episodes for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy episodes_delete on public.episodes for delete to authenticated
  using (owner_id = (select auth.uid()));

-- pipeline_stages: read-only for users
create policy pipeline_stages_select on public.pipeline_stages for select to authenticated
  using (owner_id = (select auth.uid()));

-- assets: users register their own uploads (inside their storage folder); generated assets and
-- processing results are written by the worker
create policy assets_select on public.assets for select to authenticated
  using (owner_id = (select auth.uid()));
create policy assets_insert on public.assets for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and source = 'upload'
    and status in ('pending', 'ready')
    and storage_bucket = 'assets'
    and storage_path like ((select auth.uid())::text || '/%')
    and job_id is null and provider is null and model is null
    and width is null and height is null and duration_ms is null and checksum_sha256 is null
  );
create policy assets_update on public.assets for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy assets_delete on public.assets for delete to authenticated
  using (owner_id = (select auth.uid()) and status <> 'approved');

-- jobs: read-only for users
create policy jobs_select on public.jobs for select to authenticated
  using (owner_id = (select auth.uid()));

-- pricing: readable by any signed-in user
create policy provider_pricing_select on public.provider_pricing for select to authenticated
  using (true);

-- usage ledger: read-only for users
create policy api_usage_select on public.api_usage for select to authenticated
  using (owner_id = (select auth.uid()));

-- Table and column privileges. RLS decides which rows; these decide which operations and columns.
revoke all on all tables in schema public from anon;
revoke insert, update, delete on public.pipeline_stages, public.jobs, public.api_usage,
  public.provider_pricing from authenticated;
revoke insert, delete on public.profiles from authenticated;

revoke update on public.profiles, public.universes, public.projects, public.episodes, public.assets
  from authenticated;
grant update (display_name, default_budget_usd_micros) on public.profiles to authenticated;
grant update (name, logline, description, genre, tone, visual_style) on public.universes to authenticated;
grant update (universe_id, title, concept, logline, genre, tone, target_duration_s, status,
              budget_usd_micros, cover_asset_id) on public.projects to authenticated;
grant update (title, synopsis, target_duration_s) on public.episodes to authenticated;
grant update (title, tags, project_id, episode_id) on public.assets to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- Read models (security_invoker: the caller's RLS applies, so each user sees only their rows)
-- ─────────────────────────────────────────────────────────────────────────────

create view public.episode_progress with (security_invoker = true) as
select
  e.id as episode_id,
  e.owner_id,
  e.project_id,
  count(s.*) filter (where s.status = 'completed')::int as completed_stages,
  count(s.*)::int as total_stages,
  count(s.*) filter (where s.status = 'failed')::int as failed_stages,
  count(s.*) filter (where s.status = 'awaiting_approval')::int as awaiting_approval_stages,
  (array_agg(s.stage order by s.position) filter (where s.status not in ('completed', 'cancelled')))[1] as next_stage
from public.episodes e
join public.pipeline_stages s on s.episode_id = e.id
group by e.id;

-- One row of headline numbers for the signed-in user.
create view public.workspace_stats with (security_invoker = true) as
select
  (select count(*) from public.projects)::int as project_count,
  (select count(*) from public.projects where status = 'active')::int as active_project_count,
  (select count(*) from public.episodes)::int as episode_count,
  (select count(*) from public.assets where status <> 'archived')::int as asset_count,
  (select coalesce(sum(size_bytes), 0) from public.assets)::bigint as storage_bytes,
  (select count(*) from public.jobs where status in ('queued', 'processing'))::int as active_job_count,
  (select count(*) from public.jobs where status = 'failed')::int as failed_job_count;

-- Status distributions for episodes, pipeline stages and jobs.
create view public.status_counts with (security_invoker = true) as
select 'episode'::text as entity, status::text as status, count(*)::int as count
from public.episodes group by status
union all
select 'stage', status::text, count(*)::int from public.pipeline_stages group by status
union all
select 'job', status::text, count(*)::int from public.jobs group by status;

-- API usage aggregated per UTC day and provider. The API caps responses at max_rows (1000), so
-- usage summaries must read these aggregates, never raw ledger rows.
create view public.usage_daily with (security_invoker = true) as
select
  owner_id,
  (created_at at time zone 'utc')::date as day,
  provider,
  sum(request_count)::int as requests,
  coalesce(sum(cost_usd_micros), 0)::bigint as known_cost_usd_micros,
  coalesce(sum(request_count) filter (where cost_usd_micros is null), 0)::int as unknown_cost_requests,
  coalesce(sum(cost_usd_micros) filter (where cost_source = 'price_table_estimate'), 0)::bigint as estimated_cost_usd_micros,
  coalesce(sum(request_count) filter (where not succeeded), 0)::int as failed_requests,
  coalesce(sum(request_count) filter (where is_mock), 0)::int as mock_requests
from public.api_usage
group by owner_id, (created_at at time zone 'utc')::date, provider;

-- The same, per project.
create view public.usage_daily_by_project with (security_invoker = true) as
select
  owner_id,
  project_id,
  (created_at at time zone 'utc')::date as day,
  provider,
  sum(request_count)::int as requests,
  coalesce(sum(cost_usd_micros), 0)::bigint as known_cost_usd_micros,
  coalesce(sum(request_count) filter (where cost_usd_micros is null), 0)::int as unknown_cost_requests,
  coalesce(sum(cost_usd_micros) filter (where cost_source = 'price_table_estimate'), 0)::bigint as estimated_cost_usd_micros,
  coalesce(sum(request_count) filter (where not succeeded), 0)::int as failed_requests,
  coalesce(sum(request_count) filter (where is_mock), 0)::int as mock_requests
from public.api_usage
where project_id is not null
group by owner_id, project_id, (created_at at time zone 'utc')::date, provider;

revoke all on public.episode_progress, public.workspace_stats, public.status_counts,
  public.usage_daily, public.usage_daily_by_project from anon;
grant select on public.episode_progress, public.workspace_stats, public.status_counts,
  public.usage_daily, public.usage_daily_by_project to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- Storage: private bucket, objects namespaced by owner id
-- ─────────────────────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'assets', 'assets', false, 524288000,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif',
        'video/*', 'audio/*',
        'application/pdf', 'text/plain', 'text/markdown', 'application/json', 'text/vtt',
        'application/x-subrip']
)
on conflict (id) do nothing;

create policy assets_bucket_select on storage.objects for select to authenticated
  using (bucket_id = 'assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy assets_bucket_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy assets_bucket_update on storage.objects for update to authenticated
  using (bucket_id = 'assets' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy assets_bucket_delete on storage.objects for delete to authenticated
  using (bucket_id = 'assets' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ─────────────────────────────────────────────────────────────────────────────
-- Function privileges. PostgreSQL grants EXECUTE to PUBLIC on every new function. Revoke it (and
-- any Supabase default grant) from every function in this schema, so the explicit grants to
-- service_role above are the only execute rights left. Trigger functions keep working: firing a
-- trigger does not check EXECUTE. tests/db/privileges.test.ts guards this invariant.
-- Every later migration that adds functions must end with this same block.
-- ─────────────────────────────────────────────────────────────────────────────

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as signature
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.signature);
  end loop;
end;
$$;
