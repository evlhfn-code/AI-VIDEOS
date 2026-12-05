import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STAGES } from "@/shared/domain";
import { anon, as, createPool, createUser, deleteUsers, service, user } from "./helpers";

/**
 * Row-level security, column privileges and owner consistency. Every test runs through real
 * Postgres with the same role switching PostgREST performs, so these are the rules the API
 * actually enforces.
 */

const DENIED = /row-level security|permission denied|does not belong/;

let pool: pg.Pool;
let alice: string;
let bob: string;
let aliceProject: string;
let aliceEpisode: string;
let aliceAsset: string;

async function insertUpload(owner: string, overrides: Record<string, unknown> = {}) {
  const id = randomUUID();
  const columns = {
    id,
    kind: "image",
    title: "Reference",
    storage_path: `${owner}/unsorted/image/${id}.png`,
    mime_type: "image/png",
    size_bytes: 1024,
    status: "pending",
    ...overrides,
  };
  const keys = Object.keys(columns);
  return as(pool, user(owner), (c) =>
    c.query(
      `insert into assets (${keys.join(", ")}) values (${keys.map((_, i) => `$${i + 1}`).join(", ")}) returning id`,
      Object.values(columns),
    ),
  );
}

beforeAll(async () => {
  pool = createPool();
  alice = await createUser(pool);
  bob = await createUser(pool);
  aliceProject = await as(pool, user(alice), async (c) => {
    const { rows } = await c.query(
      `insert into projects (title, concept) values ('Alice project', 'everyone is weak except me') returning id`,
    );
    return rows[0].id as string;
  });
  aliceEpisode = await as(pool, user(alice), async (c) => {
    const { rows } = await c.query(
      `insert into episodes (project_id, title) values ($1, 'Pilot') returning id`,
      [aliceProject],
    );
    return rows[0].id as string;
  });
  // An asset linked to both the project and the episode, so deleting the users in afterAll
  // exercises the cascading `set null` paths through the owner-consistency trigger.
  const asset = await insertUpload(alice, { project_id: aliceProject, episode_id: aliceEpisode });
  aliceAsset = asset.rows[0].id;
});

afterAll(async () => {
  await deleteUsers(pool, [alice, bob]);
  await pool.end();
});

describe("profiles", () => {
  it("creates a profile for each new auth user", async () => {
    const { rows } = await as(pool, user(alice), (c) => c.query(`select id from profiles`));
    expect(rows).toEqual([{ id: alice }]);
  });

  it("truncates long display names instead of failing sign-up", async () => {
    const id = randomUUID();
    await pool.query(
      `insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
       values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, $3, now(), now())`,
      [id, `long-${id}@storyforge.test`, JSON.stringify({ display_name: "x".repeat(200) })],
    );
    const { rows } = await pool.query(`select char_length(display_name) as n from profiles where id = $1`, [id]);
    expect(rows[0].n).toBe(80);
    await deleteUsers(pool, [id]);
  });
});

describe("projects and episodes", () => {
  it("assigns owner_id from the session and numbers episodes per project", async () => {
    const { rows } = await as(pool, user(alice), (c) =>
      c.query(`select owner_id, number from episodes where id = $1`, [aliceEpisode]),
    );
    expect(rows[0]).toEqual({ owner_id: alice, number: 1 });

    const second = await as(pool, user(alice), (c) =>
      c.query(`insert into episodes (project_id, title) values ($1, 'Two') returning number`, [aliceProject]),
    );
    expect(second.rows[0].number).toBe(2);
  });

  it("hides another user's rows in every table and view", async () => {
    const result = await as(pool, user(bob), async (c) => ({
      projects: (await c.query(`select id from projects`)).rowCount,
      episodes: (await c.query(`select id from episodes`)).rowCount,
      stages: (await c.query(`select id from pipeline_stages`)).rowCount,
      assets: (await c.query(`select id from assets`)).rowCount,
      progress: (await c.query(`select * from episode_progress`)).rowCount,
      statusCounts: (await c.query(`select * from status_counts`)).rowCount,
      stats: (await c.query(`select project_count, episode_count, asset_count from workspace_stats`)).rows[0],
    }));
    expect(result).toEqual({
      projects: 0,
      episodes: 0,
      stages: 0,
      assets: 0,
      progress: 0,
      statusCounts: 0,
      stats: { project_count: 0, episode_count: 0, asset_count: 0 },
    });
  });

  it("prevents updating or deleting another user's project", async () => {
    const updated = await as(pool, user(bob), (c) =>
      c.query(`update projects set title = 'pwned' where id = $1`, [aliceProject]),
    );
    const deleted = await as(pool, user(bob), (c) => c.query(`delete from projects where id = $1`, [aliceProject]));
    expect(updated.rowCount).toBe(0);
    expect(deleted.rowCount).toBe(0);
  });

  it("rejects an episode attached to someone else's project", async () => {
    await expect(
      as(pool, user(bob), (c) =>
        c.query(`insert into episodes (project_id, title) values ($1, 'Hijack')`, [aliceProject]),
      ),
    ).rejects.toThrow(DENIED);
  });

  it("rejects spoofing owner_id on insert", async () => {
    await expect(
      as(pool, user(bob), (c) => c.query(`insert into projects (owner_id, title) values ($1, 'Spoof')`, [alice])),
    ).rejects.toThrow(DENIED);
  });

  it("only lets users create draft episodes", async () => {
    await expect(
      as(pool, user(alice), (c) =>
        c.query(`insert into episodes (project_id, title, status) values ($1, 'Skip ahead', 'completed')`, [
          aliceProject,
        ]),
      ),
    ).rejects.toThrow(DENIED);
  });

  it("lets users edit episode details but not production status", async () => {
    const edited = await as(pool, user(alice), (c) =>
      c.query(`update episodes set title = 'Pilot (recut)' where id = $1`, [aliceEpisode]),
    );
    expect(edited.rowCount).toBe(1);
    await expect(
      as(pool, user(alice), (c) => c.query(`update episodes set status = 'completed' where id = $1`, [aliceEpisode])),
    ).rejects.toThrow(/permission denied/);
  });

  it("creates all 17 pipeline stages, in order, with approval gates", async () => {
    const { rows } = await as(pool, user(alice), (c) =>
      c.query(
        `select stage, position, status, requires_approval from pipeline_stages
         where episode_id = $1 order by position`,
        [aliceEpisode],
      ),
    );
    expect(rows).toHaveLength(17);
    expect(rows[0]).toMatchObject({ stage: "concept", position: 1, status: "pending" });
    expect(rows[16]).toMatchObject({ stage: "export", position: 17 });
    // The app's stage catalogue must match what the database creates: order and approval gates.
    expect(rows.map((r) => r.stage)).toEqual(STAGES.map((s) => s.key));
    expect(rows.map((r) => r.requires_approval)).toEqual(STAGES.map((s) => s.approvalGate));
  });

  it("does not let users change pipeline stage state directly", async () => {
    await expect(
      as(pool, user(alice), (c) =>
        c.query(`update pipeline_stages set status = 'completed' where episode_id = $1`, [aliceEpisode]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("reports progress and status counts through views", async () => {
    const progress = await as(pool, user(alice), (c) =>
      c.query(`select * from episode_progress where episode_id = $1`, [aliceEpisode]),
    );
    expect(progress.rows[0]).toMatchObject({
      completed_stages: 0,
      total_stages: 17,
      failed_stages: 0,
      next_stage: "concept",
    });
    const counts = await as(pool, user(alice), (c) =>
      c.query(`select status, count from status_counts where entity = 'stage'`),
    );
    expect(counts.rows).toEqual([{ status: "pending", count: 34 }]);
  });
});

describe("assets", () => {
  it("lets users register an upload inside their own storage folder", async () => {
    const result = await insertUpload(alice);
    expect(result.rowCount).toBe(1);
  });

  it("rejects linking an asset to another user's project", async () => {
    await expect(insertUpload(bob, { project_id: aliceProject })).rejects.toThrow(DENIED);
  });

  it("rejects a storage path outside the user's folder", async () => {
    await expect(insertUpload(bob, { storage_path: `${alice}/unsorted/image/${randomUUID()}.png` })).rejects.toThrow(
      DENIED,
    );
  });

  it("rejects user-inserted assets that claim to be generated, approved or already analysed", async () => {
    await expect(insertUpload(alice, { source: "generated" })).rejects.toThrow(DENIED);
    await expect(insertUpload(alice, { status: "approved" })).rejects.toThrow(DENIED);
    await expect(insertUpload(alice, { width: 1080, height: 1920 })).rejects.toThrow(DENIED);
  });

  it("lets users edit title and tags but not processing results or storage location", async () => {
    const ok = await as(pool, user(alice), (c) =>
      c.query(`update assets set title = 'Hero sheet', tags = '{hero}' where id = $1`, [aliceAsset]),
    );
    expect(ok.rowCount).toBe(1);
    for (const assignment of [`status = 'approved'`, `storage_path = 'x/y.png'`, `size_bytes = 1`, `width = 10`]) {
      await expect(
        as(pool, user(alice), (c) => c.query(`update assets set ${assignment} where id = $1`, [aliceAsset])),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("protects approved assets from deletion", async () => {
    const { rows } = await insertUpload(alice);
    await as(pool, service, (c) => c.query(`update assets set status = 'approved' where id = $1`, [rows[0].id]));
    const deleted = await as(pool, user(alice), (c) => c.query(`delete from assets where id = $1`, [rows[0].id]));
    expect(deleted.rowCount).toBe(0);
  });
});

describe("owner consistency (applies to the service role too)", () => {
  it("rejects service-role writes that link rows across users", async () => {
    await expect(
      as(pool, service, (c) =>
        c.query(
          `insert into assets (owner_id, project_id, kind, title, storage_path, mime_type, size_bytes, source)
           values ($1, $2, 'image', 'x', $3, 'image/png', 1, 'generated')`,
          [bob, aliceProject, `${bob}/x/image/${randomUUID()}.png`],
        ),
      ),
    ).rejects.toThrow(/does not belong/);
  });

  it("rejects changing a row's owner", async () => {
    await expect(
      as(pool, service, (c) => c.query(`update projects set owner_id = $1 where id = $2`, [bob, aliceProject])),
    ).rejects.toThrow(/owner_id cannot be changed/);
  });
});

describe("server-managed tables", () => {
  it("does not let users write to the usage ledger or pricing table", async () => {
    await expect(
      as(pool, user(alice), (c) =>
        c.query(`insert into api_usage (owner_id, provider, model, operation) values ($1, 'x', 'y', 'z')`, [alice]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as(pool, user(alice), (c) =>
        c.query(
          `insert into provider_pricing (provider, model, operation, unit, usd_micros_per_unit) values ('a','b','c','d',1)`,
        ),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("lets the service role record usage, visible only to its owner", async () => {
    await as(pool, service, (c) =>
      c.query(
        `insert into api_usage (owner_id, project_id, provider, model, operation, cost_usd_micros, cost_source, is_mock)
         values ($1, $2, 'mock', 'mock-image', 'image', 0, 'mock', true)`,
        [alice, aliceProject],
      ),
    );
    const mine = await as(pool, user(alice), (c) => c.query(`select id from api_usage`));
    const theirs = await as(pool, user(bob), (c) => c.query(`select id from api_usage`));
    expect(mine.rowCount).toBe(1);
    expect(theirs.rowCount).toBe(0);
  });

  it("aggregates usage per day and provider without mixing known and unknown costs", async () => {
    const carol = await createUser(pool);
    try {
      const project = (
        await as(pool, user(carol), (c) =>
          c.query(`insert into projects (title, genre) values ('Ledger', 'mystery') returning id`),
        )
      ).rows[0].id as string;
      await as(pool, service, (c) =>
        c.query(
          `insert into api_usage
             (owner_id, project_id, provider, model, operation, request_count, cost_usd_micros, cost_source, succeeded, is_mock)
           values
             ($1, $2,   'anthropic', 'm', 'text', 1, 4000, 'provider_reported',    true,  false),
             ($1, $2,   'anthropic', 'm', 'text', 2, 1500, 'price_table_estimate', true,  false),
             ($1, null, 'anthropic', 'm', 'text', 3, null, 'unknown',              false, false),
             ($1, $2,   'mock',      'm', 'image', 5, 0,   'mock',                 true,  true)`,
          [carol, project],
        ),
      );

      const daily = await as(pool, user(carol), (c) =>
        c.query(`select * from usage_daily where day = (now() at time zone 'utc')::date order by provider`),
      );
      expect(daily.rows).toHaveLength(2);
      expect(daily.rows[0]).toMatchObject({
        provider: "anthropic",
        requests: 6,
        known_cost_usd_micros: "5500",
        unknown_cost_requests: 3,
        estimated_cost_usd_micros: "1500",
        failed_requests: 3,
        mock_requests: 0,
      });
      expect(daily.rows[1]).toMatchObject({ provider: "mock", requests: 5, known_cost_usd_micros: "0", mock_requests: 5 });

      // Per-project rows leave out usage that belongs to no project.
      const byProject = await as(pool, user(carol), (c) =>
        c.query(`select provider, requests, unknown_cost_requests from usage_daily_by_project where project_id = $1 order by provider`, [
          project,
        ]),
      );
      expect(byProject.rows).toEqual([
        { provider: "anthropic", requests: 3, unknown_cost_requests: 0 },
        { provider: "mock", requests: 5, unknown_cost_requests: 0 },
      ]);

      const seenByBob = await as(pool, user(bob), (c) =>
        c.query(`select count(*)::int as n from usage_daily where owner_id = $1`, [carol]),
      );
      expect(seenByBob.rows[0].n).toBe(0);
    } finally {
      await deleteUsers(pool, [carol]);
    }
  });

  it("keeps cost fields honest: unknown cost means no amount, mock means zero", async () => {
    await expect(
      as(pool, service, (c) =>
        c.query(
          `insert into api_usage (owner_id, provider, model, operation, cost_usd_micros, cost_source)
           values ($1, 'x', 'y', 'z', 1200, 'unknown')`,
          [alice],
        ),
      ),
    ).rejects.toThrow(/check constraint/);
    await expect(
      as(pool, service, (c) =>
        c.query(
          `insert into api_usage (owner_id, provider, model, operation, cost_source)
           values ($1, 'x', 'y', 'z', 'price_table_estimate')`,
          [alice],
        ),
      ),
    ).rejects.toThrow(/check constraint/);
  });

  it("gives anonymous callers no table or view access", async () => {
    await expect(as(pool, anon, (c) => c.query(`select id from projects`))).rejects.toThrow(/permission denied/);
    await expect(as(pool, anon, (c) => c.query(`select * from workspace_stats`))).rejects.toThrow(
      /permission denied/,
    );
  });
});
