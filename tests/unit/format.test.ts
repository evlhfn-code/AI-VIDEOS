import { describe, expect, it } from "vitest";
import {
  formatBytes,
  formatCount,
  formatQuantity,
  formatRelative,
  formatTimecode,
  formatUsd,
  formatUsdInput,
  parseUsdToMicros,
} from "@/shared/format";

describe("formatUsd", () => {
  it("shows unknown costs as a dash, never as $0", () => {
    expect(formatUsd(null)).toBe("—");
    expect(formatUsd(undefined)).toBe("—");
  });

  it("formats whole cents with two decimals", () => {
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(12_500_000)).toBe("$12.50");
    expect(formatUsd(1_234_567_890_000)).toBe("$1,234,567.89");
  });

  it("keeps sub-cent amounts visible instead of rounding them to $0.00", () => {
    expect(formatUsd(1_500)).toBe("$0.0015");
    expect(formatUsd(10_000)).toBe("$0.01");
  });

  it("can show four decimals on request (unit prices)", () => {
    expect(formatUsd(3_000_000, { precise: true })).toBe("$3.0000");
  });
});

describe("parseUsdToMicros", () => {
  it("parses dollars into integer micro-USD without float error", () => {
    expect(parseUsdToMicros("12.50")).toBe(12_500_000);
    expect(parseUsdToMicros("$0.1")).toBe(100_000);
    expect(parseUsdToMicros("0.000001")).toBe(1);
    expect(parseUsdToMicros(" 25 ")).toBe(25_000_000);
  });

  it("treats blank input as no amount", () => {
    expect(parseUsdToMicros("")).toBeNull();
    expect(parseUsdToMicros("   ")).toBeNull();
  });

  it("rejects anything that is not a plain dollar amount", () => {
    for (const bad of ["abc", "-5", "1e3", "1.2345678", "1,000", "12.", ".5"]) {
      expect(() => parseUsdToMicros(bad), bad).toThrow();
    }
  });
});

describe("formatUsdInput", () => {
  it("round-trips through parseUsdToMicros", () => {
    for (const micros of [0, 1, 100_000, 12_500_000, 25_000_000, 100_000_000, 999_999_999_999]) {
      expect(parseUsdToMicros(formatUsdInput(micros))).toBe(micros);
    }
  });

  it("shows at least two decimals and no trailing zeros beyond them", () => {
    expect(formatUsdInput(25_000_000)).toBe("25.00");
    expect(formatUsdInput(12_500_000)).toBe("12.50");
    expect(formatUsdInput(1_234)).toBe("0.001234");
    expect(formatUsdInput(null)).toBe("");
  });
});

describe("formatBytes", () => {
  it("uses binary units with sensible precision", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1023)).toBe("1023 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1_500_000)).toBe("1.4 MB");
    expect(formatBytes(500 * 1024 * 1024)).toBe("500 MB");
  });

  it("refuses nonsense", () => {
    expect(formatBytes(-1)).toBe("—");
    expect(formatBytes(Number.NaN)).toBe("—");
  });
});

describe("formatTimecode", () => {
  it("formats minutes, seconds and tenths", () => {
    expect(formatTimecode(0)).toBe("0:00.0");
    expect(formatTimecode(7_040)).toBe("0:07.0");
    expect(formatTimecode(83_500)).toBe("1:23.5");
    expect(formatTimecode(59_960)).toBe("1:00.0");
  });
});

describe("formatRelative", () => {
  const now = new Date("2026-12-05T12:00:00Z");

  it("says just now for anything within 45 seconds", () => {
    expect(formatRelative("2026-12-05T11:59:30Z", now)).toBe("just now");
    expect(formatRelative("2026-12-05T12:00:20Z", now)).toBe("just now");
  });

  it("picks the largest sensible unit", () => {
    expect(formatRelative("2026-12-05T11:55:00Z", now)).toBe("5 minutes ago");
    expect(formatRelative("2026-12-05T09:00:00Z", now)).toBe("3 hours ago");
    expect(formatRelative("2026-12-04T12:00:00Z", now)).toBe("yesterday");
    expect(formatRelative("2026-11-21T12:00:00Z", now)).toBe("2 weeks ago");
    expect(formatRelative("2026-12-05T14:00:00Z", now)).toBe("in 2 hours");
  });
});

describe("formatCount and formatQuantity", () => {
  it("groups thousands", () => {
    expect(formatCount(1_204)).toBe("1,204");
  });

  it("matches the noun to the count", () => {
    expect(formatQuantity(1, "episode")).toBe("1 episode");
    expect(formatQuantity(0, "episode")).toBe("0 episodes");
    expect(formatQuantity(1_204, "call")).toBe("1,204 calls");
    expect(formatQuantity(2, "child", "children")).toBe("2 children");
  });
});
