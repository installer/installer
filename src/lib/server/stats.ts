import { DATABASE_URL } from "astro:env/server";
import { statsDatabase, type StatsDatabase } from "../stats";

/** The stats database, or undefined when DATABASE_URL is not configured. */
export function getStatsDatabase(): StatsDatabase | undefined {
  return DATABASE_URL ? statsDatabase(DATABASE_URL) : undefined;
}
