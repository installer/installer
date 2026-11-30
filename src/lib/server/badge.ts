import { renderBadge } from "../badge/badge";
import { compactCount, getRepoStats, getTotal } from "../stats";
import { statsCacheControl } from "./http";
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
 * undefined. Badges sit in READMEs, so a database outage still renders one.
 */
export async function badgeResponse(target: { owner: string; repo: string } | undefined, label: string): Promise<Response> {
  const db = getStatsDatabase();
  try {
    if (!db) throw new Error("DATABASE_URL is not set");
    const total = target ? (await getRepoStats(db, target.owner, target.repo)).total : await getTotal(db);
    return svg(renderBadge({ label, value: compactCount(total) }), statsCacheControl);
  } catch (error) {
    console.error("instl: badge failed", error);
    return svg(renderBadge({ label, value: "n/a", color: "#6e7781" }), "public, max-age=0, s-maxage=30");
  }
}

/** The label a ?label= query parameter asks for, within reason. */
export function badgeLabel(url: URL, fallback: string): string {
  const label = url.searchParams.get("label")?.trim();
  return label && label.length <= 40 ? label : fallback;
}
