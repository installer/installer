import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { countInstall, installs, statsDatabase } from "../../src/lib/stats";

// Runs against a real database when DATABASE_URL is set, inside a
// transaction that is rolled back, so it leaves no rows behind.
const url = process.env.DATABASE_URL;

class Rollback extends Error {}

describe.skipIf(!url)("countInstall against Postgres", () => {
  it("creates the day's row and increments it", async () => {
    const db = statsDatabase(url!);
    let counts: number[] = [];
    await db
      .transaction(async (tx) => {
        const event = { owner: "instl-test", repo: "rollback", platform: "linux" as const };
        await countInstall(tx, event);
        await countInstall(tx, event);
        counts = (await tx.select().from(installs).where(eq(installs.repo, "instl-test/rollback"))).map((row) => row.count);
        throw new Rollback();
      })
      .catch((error: unknown) => {
        if (!(error instanceof Rollback)) throw error;
      });
    expect(counts).toEqual([2]);
  });
});
