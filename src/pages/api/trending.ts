import type { APIRoute } from "astro";
import { getStatsDatabase } from "../../lib/server/stats";
import { json, jsonError } from "../../lib/server/http";
import { getTrending, trendingDays } from "../../lib/stats";

export const prerender = false;

export const GET: APIRoute = async () => {
  const db = getStatsDatabase();
  if (!db) return jsonError(503, "Stats are not available.");
  try {
    const trending = await getTrending(db);
    return json({
      days: trendingDays,
      trending: trending.map(({ repo, count, previous, daily }) => ({
        repository: repo,
        installs: count,
        previousInstalls: previous,
        daily: daily.map(({ day, count }) => ({ date: day, installs: count })),
      })),
    });
  } catch (error) {
    console.error("instl: /api/trending failed", error);
    return jsonError(503, "Stats are not available right now.");
  }
};
