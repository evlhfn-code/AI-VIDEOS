/** Formatting helpers shared by server and client. Pure functions; no locale surprises. */

export const MICROS_PER_USD = 1_000_000;

/**
 * Format a micro-USD amount. `null` means the cost is unknown (no pricing configured), which is
 * shown as an em dash rather than a made-up number.
 */
export function formatUsd(micros: number | null | undefined, opts: { precise?: boolean } = {}): string {
  if (micros === null || micros === undefined) return "—";
  const usd = micros / MICROS_PER_USD;
  const digits = opts.precise || (usd !== 0 && Math.abs(usd) < 0.01) ? 4 : 2;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(usd);
}

/** Parse a dollar string such as "12.50" into micro-USD. Returns null for blank input. */
export function parseUsdToMicros(input: string): number | null {
  const trimmed = input.trim().replace(/^\$/, "");
  if (trimmed === "") return null;
  if (!/^\d+(\.\d{1,6})?$/.test(trimmed)) throw new Error(`Not a dollar amount: ${input}`);
  const [whole, frac = ""] = trimmed.split(".");
  return Number(whole) * MICROS_PER_USD + Number(frac.padEnd(6, "0"));
}

/** Micro-USD back into the editable dollar string `parseUsdToMicros` accepts ("" for none). */
export function formatUsdInput(micros: number | null | undefined): string {
  if (micros === null || micros === undefined) return "";
  const [whole, frac = ""] = (micros / MICROS_PER_USD).toFixed(6).replace(/0+$/, "").split(".");
  return `${whole}.${frac.padEnd(2, "0")}`;
}

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${BYTE_UNITS[unit]}`;
}

/** 83_500 → "1:23.5"; under a minute → "0:07.0". Used for media durations. */
export function formatTimecode(ms: number): string {
  const totalTenths = Math.round(ms / 100);
  const minutes = Math.floor(totalTenths / 600);
  const seconds = Math.floor((totalTenths % 600) / 10);
  const tenths = totalTenths % 10;
  return `${minutes}:${seconds.toString().padStart(2, "0")}.${tenths}`;
}

const RELATIVE_STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["second", 60],
  ["minute", 60],
  ["hour", 24],
  ["day", 7],
  ["week", 4.345],
  ["month", 12],
  ["year", Number.POSITIVE_INFINITY],
];

export function formatRelative(date: string | Date, now: Date = new Date()): string {
  const then = typeof date === "string" ? new Date(date) : date;
  let delta = (then.getTime() - now.getTime()) / 1000;
  if (Math.abs(delta) < 45) return "just now";
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  for (const [unit, size] of RELATIVE_STEPS) {
    if (Math.abs(delta) < size) return rtf.format(Math.round(delta), unit);
    delta /= size;
  }
  return then.toISOString();
}

export function formatCount(n: number): string {
  return new Intl.NumberFormat("en-US").format(n);
}

/** A count with its noun: "1 episode", "3 episodes", "1,204 calls". */
export function formatQuantity(n: number, singular: string, plural = `${singular}s`): string {
  return `${formatCount(n)} ${n === 1 ? singular : plural}`;
}
