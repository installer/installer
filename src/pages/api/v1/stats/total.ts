import type { APIRoute } from "astro";
import { getStatsDatabase } from "../../../../lib/server/stats";
import { statsCacheControl } from "../../../../lib/server/http";
import { getTotal } from "../../../../lib/stats";

export const prerender = false;

/** Legacy: the total as plain text. Superseded by /api/stats. */
export const GET: APIRoute = async () => {
  const db = getStatsDatabase();
  try {
    if (!db) throw new Error("DATABASE_URL is not set");
    return new Response(String(await getTotal(db)), {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": statsCacheControl },
    });
  } catch (error) {
    console.error("instl: /api/v1/stats/total failed", error);
    return new Response("Stats are not available right now.", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
};
