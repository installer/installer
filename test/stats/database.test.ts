import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { countInstall, getOwnerStats, installs, statsDatabase, type StatsDatabase } from "../../src/lib/stats";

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

  it("sums the repositories of one owner and lists only those past the threshold", async () => {
    let stats: Awaited<ReturnType<typeof getOwnerStats>> | undefined;
    await inRollback(async (tx) => {
      await tx.insert(installs).values([
        { repo: "instl-test/listed", platform: "linux", day: "2199-06-30", count: 12 },
        { repo: "instl-test/listed", platform: "windows", day: "2199-06-01", count: 3 },
        { repo: "instl-test/unlisted", platform: "macos", day: "2199-06-29", count: 2 },
        { repo: "instl-testing/other", platform: "linux", day: "2199-06-30", count: 50 },
      ]);
      stats = await getOwnerStats(tx, "Instl-Test", { today });
    });
    expect(stats).toMatchObject({
      owner: "instl-test",
      total: 17,
      platforms: { linux: 12, macos: 2, windows: 3 },
      recent: { week: { installs: 14 }, month: { installs: 17 } },
      repositories: 2,
      top: [{ repo: "instl-test/listed", count: 15 }],
    });
  });
});
