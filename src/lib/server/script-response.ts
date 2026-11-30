import type { APIContext } from "astro";
import { errorScript, generateScript, parseScriptRequest, type Action } from "../instl";

const scriptHeaders = {
  "Content-Type": "text/plain; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

interface ScriptRoute {
  action: Action;
  verbose: boolean;
}

/** Serves a generated install or uninstall script for a script route. */
export function scriptResponse(context: APIContext, route: ScriptRoute): Response {
  const { owner, repo, platform } = context.params;
  const parsed = parseScriptRequest({
    owner,
    repo,
    platform: platform?.toLowerCase(),
    action: route.action,
    verbose: route.verbose,
    version: context.url.searchParams.get("version"),
    origin: context.url.origin,
  });
  if (!parsed.ok) {
    return new Response(errorScript(parsed.error), { status: 404, headers: scriptHeaders });
  }
  return new Response(generateScript(parsed.value), { status: 200, headers: scriptHeaders });
}
