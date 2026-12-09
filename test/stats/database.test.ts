import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { countInstall, getBadgeCounts, getOwnerStats, getTrending, installs, statsDatabase, type StatsDatabase } from "../../src/lib/stats";

// Runs against a real database when DATABASE_URL is set, inside a
// transaction that is rolled back, so it leaves no rows behind.
const url = process.env.DATABASE_URL;

class Rollback extends Error {}

type Transaction = Parameters<Parameters<StatsDatabase["transaction"]>[0]>[0];

/** Runs `body` in a transaction and rolls it back afterwards. */
async function inRollback(body: (tx: Transaction) => Promise<void>): Promise<void> {
  await statsDatabase(url!)
    .transaction(async (tx) => {
      await body(tx);
      throw new Rollback();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Rollback)) throw error;
    });
}

// A date far in the future, so the rows of the test are the only ones in its windows.
const today = new Date("2199-06-30T12:00:00Z");

describe.skipIf(!url)("stats against Postgres", () => {
  it("creates the day's row and increments it", async () => {
    let counts: number[] = [];
    await inRollback(async (tx) => {
      const event = { owner: "instl-test", repo: "rollback", platform: "linux" as const };
      await countInstall(tx, event);
      await countInstall(tx, event);
      counts = (await tx.select().from(installs).where(eq(installs.repo, "instl-test/rollback"))).map((row) => row.count);
    });
    expect(counts).toEqual([2]);
  });

  it("sums and ranks the repositories of one owner", async () => {
    let stats: Awaited<ReturnType<typeof getOwnerStats>> | undefined;
    await inRollback(async (tx) => {
      await tx.insert(installs).values([
        { repo: "instl-test/large", platform: "linux", day: "2199-06-30", count: 12 },
        { repo: "instl-test/large", platform: "windows", day: "2199-06-01", count: 3 },
        { repo: "instl-test/small", platform: "macos", day: "2199-06-29", count: 2 },
        { repo: "instl-testing/other", platform: "linux", day: "2199-06-30", count: 50 },
      ]);
      stats = await getOwnerStats(tx, "Instl-Test", { today });
    });
    expect(stats).toMatchObject({
      owner: "instl-test",
      total: 17,
      platforms: { unix: 0, linux: 12, macos: 2, windows: 3 },
      recent: { week: { installs: 14 }, month: { installs: 17 } },
      repositories: 2,
      top: [
        { repo: "instl-test/large", count: 15 },
        { repo: "instl-test/small", count: 2 },
      ],
    });
  });

  it("counts every Linux and macOS install for the unix badge", async () => {
    let counts: Awaited<ReturnType<typeof getBadgeCounts>> | undefined;
    await inRollback(async (tx) => {
      await tx.insert(installs).values([
        { repo: "instl-test/badge", platform: "unix", day: "2199-06-30", count: 5 },
        { repo: "instl-test/badge", platform: "linux", day: "2199-06-30", count: 4 },
        { repo: "instl-test/badge", platform: "macos", day: "2199-06-01", count: 3 },
        { repo: "instl-test/badge", platform: "windows", day: "2199-06-30", count: 2 },
      ]);
      counts = await getBadgeCounts(tx, { owner: "instl-test", repo: "badge" }, { today });
    });
    expect(counts?.unix).toEqual({ all: 12, month: 12, week: 9 });
    expect(counts?.linux).toEqual({ all: 4, month: 4, week: 4 });
    expect(counts?.all.all).toBe(14);
  });

  it("ranks repositories by damped growth over the week before", async () => {
    let trending: Awaited<ReturnType<typeof getTrending>> = [];
    await inRollback(async (tx) => {
      await tx.insert(installs).values([
        // From 300 to 900: steady and large.
        { repo: "instl-test/large", platform: "linux", day: "2199-06-28", count: 900 },
        { repo: "instl-test/large", platform: "linux", day: "2199-06-20", count: 300 },
        // From 1 to 12: a big ratio on few installs, damped below the large one.
        { repo: "instl-test/small", platform: "linux", day: "2199-06-30", count: 12 },
        { repo: "instl-test/small", platform: "linux", day: "2199-06-17", count: 1 },
        // From 0 to 3: few installs still trend, below both damped ratios.
        { repo: "instl-test/few", platform: "linux", day: "2199-06-29", count: 3 },
        // Shrinking: does not qualify.
        { repo: "instl-test/shrinking", platform: "linux", day: "2199-06-29", count: 20 },
        { repo: "instl-test/shrinking", platform: "linux", day: "2199-06-18", count: 40 },
      ]);
      trending = await getTrending(tx, { today });
    });
    expect(trending.map(({ repo, count, previous }) => ({ repo, count, previous }))).toEqual([
      { repo: "instl-test/large", count: 900, previous: 300 },
      { repo: "instl-test/small", count: 12, previous: 1 },
      { repo: "instl-test/few", count: 3, previous: 0 },
    ]);
    expect(trending[0]?.daily).toHaveLength(14);
    expect(trending[0]?.daily[0]?.day).toBe("2199-06-17");
    expect(trending[0]?.daily.find((d) => d.day === "2199-06-20")?.count).toBe(300);
  });
});
