/** Small, dependency-free scale helpers for server-rendered charts. */

/** Round a maximum up to a "nice" axis bound: 1, 2, 2.5, 5 or 10 times a power of ten. */
export function niceCeiling(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const magnitude = 10 ** exponent;
  const fraction = value / magnitude;
  const step = [1, 2, 2.5, 5, 10].find((s) => fraction <= s + 1e-9) ?? 10;
  return step * magnitude;
}

/** Share of a whole, guarding against an empty whole. */
export function share(part: number, whole: number): number {
  return whole > 0 ? part / whole : 0;
}

/** Percentage label with no false precision: "<1%" for small non-zero shares. */
export function formatShare(fraction: number): string {
  if (fraction <= 0) return "0%";
  if (fraction < 0.01) return "<1%";
  return `${Math.round(fraction * 100)}%`;
}
