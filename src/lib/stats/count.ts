import { sql } from "drizzle-orm";
import type { Platform } from "../instl";
import type { StatsDatabase } from "./client";
import { installs } from "./schema";

/** Owners whose requests are monitoring traffic, not installs. */
const ignoredOwners = new Set(["status-health-check"]);

const botPattern = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|scanner|monitor/i;

/**
 * Whether a script request counts as an install. Browsers (people reading the
 * script) and crawlers do not count; curl, wget and PowerShell do. PowerShell
 * sends a Mozilla-style user agent that names PowerShell.
 */
export function shouldCount(owner: string, userAgent: string | null): boolean {
  if (ignoredOwners.has(owner.toLowerCase())) return false;
  const agent = userAgent ?? "";
  if (botPattern.test(agent)) return false;
  if (agent.startsWith("Mozilla/") && !/PowerShell/i.test(agent)) return false;
  return true;
}

export interface InstallEvent {
  owner: string;
  repo: string;
  platform: Platform;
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
