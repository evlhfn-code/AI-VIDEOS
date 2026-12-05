import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import pg from "pg";

/**
 * Helpers for database tests. They connect to the local Supabase Postgres
 * (`supabase start`) as the superuser, then impersonate roles the same way PostgREST does:
 * `set local role` plus `request.jwt.claims`, so auth.uid() and RLS behave as in production.
 */

export const DB_URL =
  process.env.SUPABASE_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

export function createPool(): pg.Pool {
  return new pg.Pool({ connectionString: DB_URL, max: 4 });
}

export async function createUser(pool: pg.Pool): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
     values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, '{}'::jsonb, now(), now())`,
    [id, `test-${id}@storyforge.test`],
  );
  return id;
}

export async function deleteUsers(pool: pg.Pool, ids: string[]): Promise<void> {
  if (ids.length > 0) await pool.query(`delete from auth.users where id = any($1::uuid[])`, [ids]);
}

type Role = { kind: "user"; id: string } | { kind: "service" } | { kind: "anon" };

/** Run `fn` inside a transaction as the given role. The transaction is committed. */
export async function as<T>(
  pool: pg.Pool,
  role: Role,
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    if (role.kind === "user") {
      await client.query("set local role authenticated");
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: role.id, role: "authenticated" }),
      ]);
    } else if (role.kind === "service") {
      await client.query("set local role service_role");
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ role: "service_role" }),
      ]);
    } else {
      await client.query("set local role anon");
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ role: "anon" }),
      ]);
    }
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

export const user = (id: string): Role => ({ kind: "user", id });
export const service: Role = { kind: "service" };
export const anon: Role = { kind: "anon" };

let api: { url: string; secretKey: string } | undefined;

/**
 * URL and secret key of the local Supabase API, for tests that go through HTTP (Storage, RPCs as
 * the worker calls them). Taken from the environment if set, otherwise from `supabase status`.
 */
export function localApi(): { url: string; secretKey: string } {
  if (api) return api;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (url && secretKey) return (api = { url, secretKey });
  const out = execFileSync("pnpm", ["exec", "supabase", "status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const status = JSON.parse(out) as { API_URL: string; SECRET_KEY: string };
  return (api = { url: status.API_URL, secretKey: status.SECRET_KEY });
}
