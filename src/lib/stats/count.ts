import { sql } from "drizzle-orm";
import type { ScriptPlatform } from "../instl";
import type { StatsDatabase } from "./client";
import { installs } from "./schema";

export interface InstallEvent {
  owner: string;
  repo: string;
  platform: ScriptPlatform;
  /** Defaults to now. */
  at?: Date;
}

/** The upsert that adds one install to the day's counter. */
export function installUpsert(db: Pick<StatsDatabase, "insert">, { owner, repo, platform, at = new Date() }: InstallEvent) {
  return db
    .insert(installs)
    .values({ repo: `${owner}/${repo}`.toLowerCase(), platform, day: at.toISOString().slice(0, 10), count: 1 })
    .onConflictDoUpdate({
      target: [installs.repo, installs.platform, installs.day],
      set: { count: sql`${installs.count} + 1` },
    });
}

/** Adds one install to today's counter for the repository and platform. */
export async function countInstall(db: Pick<StatsDatabase, "insert">, event: InstallEvent): Promise<void> {
  await installUpsert(db, event);
}
