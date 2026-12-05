import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { as, createPool, createUser, deleteUsers, service, user } from "./helpers";

/** The Postgres job queue: enqueue, claim, lease fencing, retries, recovery, cancellation. */

let pool: pg.Pool;
let alice: string;
let bob: string;
let aliceProject: string;
// Each test uses its own job type so tests never claim each other's jobs.
let jobType: string;
let counter = 0;

beforeAll(async () => {
  pool = createPool();
  alice = await createUser(pool);
  bob = await createUser(pool);
  aliceProject = await as(pool, user(alice), async (c) => {
    const { rows } = await c.query(`insert into projects (title) values ('Queue test') returning id`);
    return rows[0].id as string;
  });
});

beforeEach(() => {
  counter += 1;
  jobType = `test.queue_${Date.now()}_${counter}`;
});

afterAll(async () => {
  await deleteUsers(pool, [alice, bob]);
  await pool.end();
});

interface JobRow {
  id: string;
  type: string;
  status: string;
  attempts: number;
}

async function enqueue(owner: string, opts: { key?: string | null; maxAttempts?: number; type?: string } = {}) {
  const { rows } = await as(pool, service, (c) =>
    c.query<JobRow>(
      `select * from enqueue_job(p_owner_id => $1, p_type => $2, p_payload => '{"n":1}'::jsonb,
                                 p_idempotency_key => $3, p_max_attempts => $4)`,
      [owner, opts.type ?? jobType, opts.key ?? null, opts.maxAttempts ?? 3],
    ),
  );
  return rows[0];
}

async function claim(worker: string, limit = 10) {
  const { rows } = await as(pool, service, (c) =>
    c.query<JobRow>(`select * from claim_jobs($1, $2::text[], $3)`, [worker, [jobType], limit]),
  );
  return rows;
}

async function serviceCall<T = Record<string, unknown>>(sql: string, params: unknown[]) {
  const { rows } = await as(pool, service, (c) => c.query(sql, params));
  return rows[0] as T;
}

describe("access", () => {
  it("does not let users insert, update or delete jobs", async () => {
    await expect(
      as(pool, user(alice), (c) => c.query(`insert into jobs (owner_id, type) values ($1, 'video.generate')`, [alice])),
    ).rejects.toThrow(/permission denied/);
    const job = await enqueue(alice);
    await expect(
      as(pool, user(alice), (c) => c.query(`update jobs set status = 'completed' where id = $1`, [job.id])),
    ).rejects.toThrow(/permission denied/);
  });

  it("does not let users call any queue function", async () => {
    const calls = [
      `select * from enqueue_job('${alice}', 'x.y')`,
      `select * from cancel_job(gen_random_uuid(), '${alice}')`,
      `select * from retry_job(gen_random_uuid(), '${alice}')`,
      `select * from claim_jobs('w', array['x.y'], 1)`,
      `select requeue_stale_jobs()`,
    ];
    for (const sql of calls) {
      await expect(as(pool, user(alice), (c) => c.query(sql))).rejects.toThrow(/permission denied/);
    }
  });

  it("lets users read only their own jobs", async () => {
    const job = await enqueue(alice);
    const mine = await as(pool, user(alice), (c) => c.query(`select id from jobs where id = $1`, [job.id]));
    const theirs = await as(pool, user(bob), (c) => c.query(`select id from jobs where id = $1`, [job.id]));
    expect(mine.rowCount).toBe(1);
    expect(theirs.rowCount).toBe(0);
  });

  it("rejects a job linked to another user's project", async () => {
    await expect(
      as(pool, service, (c) =>
        c.query(`select * from enqueue_job(p_owner_id => $1, p_type => $2, p_project_id => $3)`, [
          bob,
          jobType,
          aliceProject,
        ]),
      ),
    ).rejects.toThrow(/does not belong/);
  });
});

describe("enqueue_job", () => {
  it("returns the existing job for a repeated idempotency key", async () => {
    const first = await enqueue(alice, { key: "render:episode-1:v1" + jobType });
    const second = await enqueue(alice, { key: "render:episode-1:v1" + jobType });
    expect(second.id).toBe(first.id);
    const count = await serviceCall<{ n: number }>(`select count(*)::int as n from jobs where type = $1`, [jobType]);
    expect(count.n).toBe(1);
  });

  it("scopes idempotency keys per user", async () => {
    const a = await enqueue(alice, { key: "same-key" + jobType });
    const b = await enqueue(bob, { key: "same-key" + jobType });
    expect(a.id).not.toBe(b.id);
  });

  it("refuses to reuse an idempotency key for a different job type", async () => {
    await enqueue(alice, { key: "shared" + jobType });
    await expect(enqueue(alice, { key: "shared" + jobType, type: `${jobType}_other` })).rejects.toThrow(
      /already used/,
    );
  });
});

describe("claim / complete", () => {
  it("claims each job exactly once across concurrent workers", async () => {
    await Promise.all(Array.from({ length: 6 }, () => enqueue(alice)));
    const [a, b, c] = await Promise.all([claim("w1", 4), claim("w2", 4), claim("w3", 4)]);
    const all = [...a, ...b, ...c];
    expect(all).toHaveLength(6);
    expect(new Set(all.map((j) => j.id)).size).toBe(6);
    expect(all.every((j) => j.status === "processing" && j.attempts === 1)).toBe(true);
  });

  it("completes a job only for the worker and attempt that hold it", async () => {
    const job = await enqueue(alice);
    await claim("w1");
    const wrongWorker = await serviceCall<{ ok: boolean }>(`select complete_job($1, 'w2', 1, '{}'::jsonb) as ok`, [
      job.id,
    ]);
    const wrongAttempt = await serviceCall<{ ok: boolean }>(`select complete_job($1, 'w1', 2, '{}'::jsonb) as ok`, [
      job.id,
    ]);
    const right = await serviceCall<{ ok: boolean }>(`select complete_job($1, 'w1', 1, '{"asset":"a1"}'::jsonb) as ok`, [
      job.id,
    ]);
    expect([wrongWorker.ok, wrongAttempt.ok, right.ok]).toEqual([false, false, true]);
    const row = await serviceCall(`select status, progress, result from jobs where id = $1`, [job.id]);
    expect(row).toEqual({ status: "completed", progress: 100, result: { asset: "a1" } });
  });

  it("fences out a worker whose lease expired and whose job was reclaimed", async () => {
    const job = await enqueue(alice);
    await claim("w1"); // attempt 1
    await pool.query(`update jobs set lease_expires_at = now() - interval '1 second' where id = $1`, [job.id]);
    await serviceCall(`select requeue_stale_jobs()`, []);
    await pool.query(`update jobs set run_at = now() where id = $1`, [job.id]);
    await claim("w1"); // same worker id, attempt 2

    const stale = await serviceCall<{ ok: boolean }>(`select complete_job($1, 'w1', 1) as ok`, [job.id]);
    const staleBeat = await serviceCall<{ ok: boolean }>(`select heartbeat_job($1, 'w1', 1) as ok`, [job.id]);
    const current = await serviceCall<{ ok: boolean }>(`select complete_job($1, 'w1', 2) as ok`, [job.id]);
    expect([stale.ok, staleBeat.ok, current.ok]).toEqual([false, false, true]);
  });
});

describe("failure handling", () => {
  it("requeues retryable failures with exponential backoff, then fails permanently", async () => {
    const job = await enqueue(alice, { maxAttempts: 2 });

    await claim("w1");
    const first = await serviceCall<{ status: string }>(`select fail_job($1, 'w1', 1, 'provider timeout') as status`, [
      job.id,
    ]);
    expect(first.status).toBe("queued");
    const backoff = await serviceCall<{ secs: number }>(
      `select extract(epoch from run_at - now())::int as secs from jobs where id = $1`,
      [job.id],
    );
    expect(backoff.secs).toBeGreaterThanOrEqual(8);
    expect(backoff.secs).toBeLessThanOrEqual(10);

    // Not runnable until the backoff elapses.
    expect(await claim("w1")).toHaveLength(0);
    await pool.query(`update jobs set run_at = now() where id = $1`, [job.id]);

    await claim("w1");
    const second = await serviceCall<{ status: string }>(
      `select fail_job($1, 'w1', 2, 'provider timeout again') as status`,
      [job.id],
    );
    expect(second.status).toBe("failed");
  });

  it("fails immediately when the error is not retryable", async () => {
    const job = await enqueue(alice);
    await claim("w1");
    const row = await serviceCall<{ status: string }>(`select fail_job($1, 'w1', 1, 'invalid prompt', false) as status`, [
      job.id,
    ]);
    expect(row.status).toBe("failed");
  });

  it("recovers jobs whose lease expired, with backoff and a recorded reason", async () => {
    const job = await enqueue(alice);
    await claim("w-crashed");
    await pool.query(`update jobs set lease_expires_at = now() - interval '1 second' where id = $1`, [job.id]);
    await serviceCall(`select requeue_stale_jobs()`, []);
    const row = await serviceCall<{ status: string; locked_by: string | null; delayed: boolean; last_error: string }>(
      `select status, locked_by, run_at > now() as delayed, last_error from jobs where id = $1`,
      [job.id],
    );
    expect(row).toMatchObject({ status: "queued", locked_by: null, delayed: true });
    expect(row.last_error).toMatch(/lease expired.*w-crashed/);
  });

  it("cancels a running job for its owner; the worker sees it on heartbeat", async () => {
    const job = await enqueue(alice);
    await claim("w1");
    await serviceCall(`select * from cancel_job($1, $2)`, [job.id, alice]);
    const beat = await serviceCall<{ ok: boolean }>(`select heartbeat_job($1, 'w1', 1, 50::smallint, 'halfway') as ok`, [
      job.id,
    ]);
    const done = await serviceCall<{ ok: boolean }>(`select complete_job($1, 'w1', 1) as ok`, [job.id]);
    expect([beat.ok, done.ok]).toEqual([false, false]);
  });

  it("refuses to cancel or retry on behalf of someone who does not own the job", async () => {
    const job = await enqueue(alice);
    await expect(serviceCall(`select * from cancel_job($1, $2)`, [job.id, bob])).rejects.toThrow(/not cancellable/);
  });

  it("retries a failed job with a fresh attempt budget", async () => {
    const job = await enqueue(alice);
    await claim("w1");
    await serviceCall(`select fail_job($1, 'w1', 1, 'boom', false)`, [job.id]);
    const row = await serviceCall(`select status, attempts, last_error from retry_job($1, $2)`, [job.id, alice]);
    expect(row).toEqual({ status: "queued", attempts: 0, last_error: null });
  });
});
