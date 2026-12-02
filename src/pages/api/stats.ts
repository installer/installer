import type { APIRoute } from "astro";
import { getStatsDatabase } from "../../lib/server/stats";
import { json, jsonError } from "../../lib/server/http";
import { getSiteStats } from "../../lib/stats";

export const prerender = false;

export const GET: APIRoute = async () => {
  const db = getStatsDatabase();
  if (!db) return jsonError(503, "Stats are not available.");
  try {
    const stats = await getSiteStats(db);
    return json({
      total: stats.total,
      platforms: stats.platforms,
      recent: stats.recent,
      repositories: stats.repositories,
      top: stats.top.map(({ repo, count }) => ({ repository: repo, installs: count })),
      daily: stats.daily.map(({ day, count }) => ({ date: day, installs: count })),
    });
  } catch (error) {
    console.error("instl: /api/stats failed", error);
    return jsonError(503, "Stats are not available right now.");
  }
};
