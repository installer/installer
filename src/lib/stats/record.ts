import type { ScriptRequest } from "../instl";
import { statsDatabase } from "./client";
import { countInstall } from "./count";

/**
 * Counts an install in the database behind the pooled URL. Runs after the
 * script response is on its way, so a failure only gets logged.
 */
export async function recordInstall(databaseUrl: string, { owner, repo, platform }: ScriptRequest): Promise<void> {
  try {
    await countInstall(statsDatabase(databaseUrl), { owner, repo, platform });
  } catch (error) {
    console.error(`instl: could not count an install of ${owner}/${repo} (${platform})`, error);
  }
}
