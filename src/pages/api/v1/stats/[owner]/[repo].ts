import type { APIRoute } from "astro";
import { getStatsDatabase } from "../../../../../lib/server/stats";
import { json, jsonError, repoParams } from "../../../../../lib/server/http";
import { getRepoStats } from "../../../../../lib/stats";

export const prerender = false;

/** Legacy: per-platform totals of one repository. Superseded by /api/stats/{owner}/{repo}. */
export const GET: APIRoute = async ({ params }) => {
  const target = repoParams(params);
  if (!target) return jsonError(404, "Not a valid GitHub repository name.");
  const db = getStatsDatabase();
  if (!db) return jsonError(503, "Stats are not available.");
  try {
    const stats = await getRepoStats(db, target.owner, target.repo);
    return json({ ...stats.platforms, total: stats.total });
  } catch (error) {
    console.error(`instl: /api/v1/stats/${target.owner}/${target.repo} failed`, error);
    return jsonError(503, "Stats are not available right now.");
  }
};
