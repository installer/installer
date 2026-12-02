import { compactCount, getRepoStats, getTotal } from "../stats";
import { json, statsErrorCacheControl } from "./http";
import { getStatsDatabase } from "./stats";

/**
 * Legacy shields.io endpoint badge (https://shields.io/badges/endpoint-badge),
 * still embedded in READMEs. New badges use /{owner}/{repo}/badge.svg.
 */
export async function shieldsResponse(target: { owner: string; repo: string } | undefined, label: string): Promise<Response> {
  const db = getStatsDatabase();
  try {
    if (!db) throw new Error("DATABASE_URL is not set");
    const total = target ? (await getRepoStats(db, target.owner, target.repo)).total : await getTotal(db);
    return json({ schemaVersion: 1, label, message: compactCount(total), color: "1a7f37" });
  } catch (error) {
    console.error("instl: shields.io badge failed", error);
    return json({ schemaVersion: 1, label, message: "n/a", color: "lightgrey", isError: true }, { headers: { "Cache-Control": statsErrorCacheControl } });
  }
}
