import type { APIRoute } from "astro";
import { getStatsDatabase } from "../../../lib/server/stats";
import { json, jsonError } from "../../../lib/server/http";
import { getLegacyStats } from "../../../lib/stats";

export const prerender = false;

/** Legacy: totals keyed by "owner/repo/platform". Superseded by /api/stats. */
export const GET: APIRoute = async () => {
  const db = getStatsDatabase();
  if (!db) return jsonError(503, "Stats are not available.");
  try {
    return json(await getLegacyStats(db));
  } catch (error) {
    console.error("instl: /api/v1/stats failed", error);
    return jsonError(503, "Stats are not available right now.");
  }
};
