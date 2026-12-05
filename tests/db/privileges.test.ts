import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPool } from "./helpers";

/**
 * Schema-wide privilege invariants. These catch a future migration that forgets to lock down a
 * new table or function, which no per-feature test would notice.
 */

/** Functions end users may call directly. Empty in Milestone 1: users only use tables and views. */
const USER_CALLABLE_FUNCTIONS: string[] = [];

let pool: pg.Pool;

beforeAll(() => {
  pool = createPool();
});

afterAll(async () => {
  await pool.end();
});

describe("privilege invariants", () => {
  it("grants anon nothing on any table or view in public", async () => {
    const { rows } = await pool.query(
      `select table_name, privilege_type from information_schema.role_table_grants
       where table_schema = 'public' and grantee = 'anon'`,
    );
    expect(rows).toEqual([]);
  });

  it("lets anon execute no function in public", async () => {
    const { rows } = await pool.query(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`,
    );
    expect(rows).toEqual([]);
  });

  it("lets authenticated users execute only allow-listed functions", async () => {
    const { rows } = await pool.query<{ proname: string }>(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute')
       order by 1`,
    );
    expect(rows.map((r) => r.proname)).toEqual(USER_CALLABLE_FUNCTIONS);
  });

  it("enables row-level security on every table in public", async () => {
    const { rows } = await pool.query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });

  it("creates every view with security_invoker so RLS applies to the caller", async () => {
    const { rows } = await pool.query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'v'
         and not coalesce(c.reloptions @> array['security_invoker=true'], false)`,
    );
    expect(rows).toEqual([]);
  });

  it("pins search_path on every function", async () => {
    const { rows } = await pool.query(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`,
    );
    expect(rows).toEqual([]);
  });
});
