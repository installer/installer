import { isValidOwner, isValidRepo } from "../instl";

/** Read-only stats responses: one minute at the CDN, then stale while it refreshes. */
export const statsCacheControl = "public, max-age=0, s-maxage=60, stale-while-revalidate=600";

/** Stats responses rendered without data: briefly cached, never served stale, so an outage clears soon after it ends. */
export const statsErrorCacheControl = "public, max-age=0, s-maxage=30";

/** Responses that only depend on the URL: an hour in the browser, a day at the CDN. */
export const commandsCacheControl = "public, max-age=3600, s-maxage=86400";

export function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json; charset=utf-8");
  if (!headers.has("Cache-Control")) headers.set("Cache-Control", statsCacheControl);
  headers.set("Access-Control-Allow-Origin", "*");
  return new Response(JSON.stringify(data, null, 2) + "\n", { ...init, headers });
}

export function jsonError(status: number, message: string): Response {
  return json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

/** The validated owner and repo of a route, or undefined. */
export function repoParams(params: Record<string, string | undefined>): { owner: string; repo: string } | undefined {
  const { owner = "", repo = "" } = params;
  return isValidOwner(owner) && isValidRepo(repo) ? { owner, repo } : undefined;
}
