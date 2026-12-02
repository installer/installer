import type { APIRoute } from "astro";
import { isValidOwner } from "../../../lib/instl";
import { getStatsDatabase } from "../../../lib/server/stats";
import { json, jsonError } from "../../../lib/server/http";
import { getOwnerStats } from "../../../lib/stats";

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const owner = params.owner ?? "";
  if (!isValidOwner(owner)) return jsonError(404, "Not a valid GitHub owner name.");
  const db = getStatsDatabase();
  if (!db) return jsonError(503, "Stats are not available.");
  try {
    const stats = await getOwnerStats(db, owner);
    return json({
      owner: stats.owner,
      total: stats.total,
      platforms: stats.platforms,
      recent: stats.recent,
      repositories: stats.repositories,
      top: stats.top.map(({ repo, count }) => ({ repository: repo, installs: count })),
      daily: stats.daily.map(({ day, count }) => ({ date: day, installs: count })),
    });
  } catch (error) {
    console.error(`instl: /api/stats/${owner} failed`, error);
    return jsonError(503, "Stats are not available right now.");
  }
};
