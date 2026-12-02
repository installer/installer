import type { APIRoute } from "astro";
import { getStatsDatabase } from "../../../../lib/server/stats";
import { json, jsonError, repoParams } from "../../../../lib/server/http";
import { getRepoStats } from "../../../../lib/stats";

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const target = repoParams(params);
  if (!target) return jsonError(404, "Not a valid GitHub repository name.");
  const db = getStatsDatabase();
  if (!db) return jsonError(503, "Stats are not available.");
  try {
    const stats = await getRepoStats(db, target.owner, target.repo);
    return json({
      repository: stats.repo,
      total: stats.total,
      platforms: stats.platforms,
      recent: stats.recent,
      daily: stats.daily.map(({ day, count }) => ({ date: day, installs: count })),
    });
  } catch (error) {
    console.error(`instl: /api/stats/${target.owner}/${target.repo} failed`, error);
    return jsonError(503, "Stats are not available right now.");
  }
};
