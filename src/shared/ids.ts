/** Lower-case canonical UUID, as Postgres `gen_random_uuid()` and `crypto.randomUUID()` produce. */
export const UUID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

const UUID_RE = new RegExp(`^${UUID_PATTERN}$`, "i");

/** Route params are user input: check them before they reach a uuid column. */
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}
