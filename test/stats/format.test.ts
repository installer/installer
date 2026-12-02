import { describe, expect, it } from "vitest";
import { compactCount, fillDays, fullCount, groupCounts, recentCounts, windowStart } from "../../src/lib/stats";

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
      { day: "2026-03-01", platform: "unix", count: 2 },
      { day: "2026-03-01", platform: "windows", count: 1 },
    ];
    expect(fillDays(rows, 3, today)).toEqual([
      { day: "2026-02-28", count: 0, platforms: { unix: 0, linux: 0, macos: 0, windows: 0 } },
      { day: "2026-03-01", count: 7, platforms: { unix: 2, linux: 4, macos: 0, windows: 1 } },
      { day: "2026-03-02", count: 0, platforms: { unix: 0, linux: 0, macos: 0, windows: 0 } },
    ]);
  });

  it("sums the last 7 and 30 days of a series into the recent counts", () => {
    const rows = [
      { day: "2026-03-02", platform: "linux", count: 2 },
      { day: "2026-02-24", platform: "macos", count: 3 },
      { day: "2026-02-23", platform: "windows", count: 5 },
      { day: "2026-01-31", platform: "linux", count: 7 },
    ];
    expect(recentCounts(fillDays(rows, 90, today))).toEqual({
      week: { installs: 5, platforms: { unix: 0, linux: 2, macos: 3, windows: 0 } },
      month: { installs: 10, platforms: { unix: 0, linux: 2, macos: 3, windows: 5 } },
    });
  });

  it("groups the counts of install.sh and the older /linux and /macos URLs", () => {
    expect(groupCounts({ unix: 5, linux: 4, macos: 3, windows: 2 })).toEqual({ unix: 12, windows: 2 });
  });
});
