import { waitUntil } from "@vercel/functions";
import { repoScriptResponse, type ScriptRoute } from "../lib/instl/response";
import type { ScriptRequest } from "../lib/instl/request";
import { shouldCount } from "../lib/stats/countable";

// The repository script routes as a Vercel function of their own. The Astro
// function runs in fra1, next to the database; this one imports neither Astro
// nor, until it counts, the database driver, so it starts fast, and it runs in
// regions around the world (src/integrations/script-function.ts). The Astro
// routes serve the same scripts in development.

const variants: Record<string, ScriptRoute> = {
  "": { action: "install", verbose: false },
  verbose: { action: "install", verbose: true },
  uninstall: { action: "uninstall", verbose: false },
};

export function serveScript(request: Request): Response {
  const url = new URL(request.url);
  const [owner, repo, platform, variant = "", ...rest] = url.pathname.split("/").slice(1).map(decode);
  const route = variants[variant];
  const result = route && rest.length === 0 ? repoScriptResponse(url, { owner, repo, platform }, route) : undefined;
  if (!result) return new Response("Not found\n", { status: 404 });
  if (result.install && shouldCount(result.install.owner, request.headers.get("user-agent"))) {
    waitUntil(recordInstall(result.install));
  }
  return result.response;
}

export default { fetch: serveScript };

function decode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** Counts an install after the response. The import keeps the database driver out of the cold start. */
async function recordInstall(install: ScriptRequest): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return;
  const stats = await import("../lib/stats/record");
  await stats.recordInstall(databaseUrl, install);
}
