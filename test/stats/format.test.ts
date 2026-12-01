import { describe, expect, it } from "vitest";
import { compactCount, fillDays, fullCount, windowStart } from "../../src/lib/stats";

describe("compactCount", () => {
  it.each([
    [0, "0"],
    [999, "999"],
    [1000, "1k"],
    [1234, "1.2k"],
    [12_345, "12k"],
    [999_999, "999k"],
    [1_250_000, "1.2M"],
    [3_000_000_000, "3B"],
  ])("%d -> %s", (value, text) => {
    expect(compactCount(value)).toBe(text);
  });

  it("writes full counts with separators", () => {
    expect(fullCount(1234567)).toBe("1,234,567");
  });
});

describe("daily windows", () => {
  const today = new Date("2026-03-02T15:00:00Z");

  it("starts the window so that it ends today", () => {
    expect(windowStart(3, today)).toBe("2026-02-28");
  });

  it("fills missing days with zero", () => {
    const rows = [
      { day: "2026-03-01", platform: "linux", count: "4" },
      { day: "2026-03-01", platform: "windows", count: 1 },
    ];
    expect(fillDays(rows, 3, today)).toEqual([
      { day: "2026-02-28", count: 0, platforms: { linux: 0, macos: 0, windows: 0 } },
      { day: "2026-03-01", count: 5, platforms: { linux: 4, macos: 0, windows: 1 } },
      { day: "2026-03-02", count: 0, platforms: { linux: 0, macos: 0, windows: 0 } },
    ]);
  });
});
