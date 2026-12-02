import { badgeValue, parseBadgeParams, renderBadge } from "../badge/badge";
import { getBadgeCounts } from "../stats";
import { statsCacheControl, statsErrorCacheControl } from "./http";
import { getStatsDatabase } from "./stats";

function svg(body: string, cacheControl: string): Response {
  return new Response(body, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": cacheControl,
      "Access-Control-Allow-Origin": "*",
    },
  });
}

/**
 * Install count badge for a repository, or for all installs when target is
 * undefined, styled by the query parameters of url. Badges sit in READMEs,
 * so a database outage still renders one.
 */
export async function badgeResponse(target: { owner: string; repo: string } | undefined, url: URL): Promise<Response> {
  const params = parseBadgeParams(url.searchParams);
  const style = { label: params.label, style: params.style, labelColor: params.labelColor, logo: params.logo };
  const db = getStatsDatabase();
  try {
    if (!db) throw new Error("DATABASE_URL is not set");
    const counts = await getBadgeCounts(db, target);
    const count = counts[params.platform ?? "all"][params.period];
    return svg(renderBadge({ ...style, value: badgeValue(count, params.period), color: params.color }), statsCacheControl);
  } catch (error) {
    console.error("instl: badge failed", error);
    return svg(renderBadge({ ...style, value: "n/a", color: "gray" }), statsErrorCacheControl);
  }
}
