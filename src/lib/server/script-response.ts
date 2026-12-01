import { waitUntil } from "@vercel/functions";
import type { APIContext } from "astro";
import { errorScript, generateMachineScript, generateScript, parseMachineScriptRequest, parseScriptRequest, siteOrigin, subdomainOfHost, subdomains, type Action, type MachineAction, type ScriptRequest } from "../instl";
import { countInstall, shouldCount } from "../stats";
import { getStatsDatabase } from "./stats";

const scriptHeaders = {
  "Content-Type": "text/plain; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

interface ScriptRoute {
  action: Action;
  verbose: boolean;
}

/**
 * Serves a generated install or uninstall script for a script route. On the
 * uninstall subdomain every script route serves the uninstall script, and on a
 * subdomain without repository scripts it serves the 404 page.
 */
export function scriptResponse(context: APIContext, route: ScriptRoute): Response | Promise<Response> {
  const { owner, repo, platform } = context.params;
  const subdomain = subdomainOfHost(context.url.hostname);
  const action = subdomain ? subdomains[subdomain].repo : route.action;
  if (!action) return context.rewrite("/404");
  const parsed = parseScriptRequest({
    owner,
    repo,
    platform: platform?.toLowerCase(),
    action,
    verbose: route.verbose,
    version: context.url.searchParams.get("version"),
    origin: siteOrigin(context.url),
  });
  if (!parsed.ok) {
    return new Response(errorScript(parsed.error), { status: 404, headers: scriptHeaders });
  }
  const response = new Response(generateScript(parsed.value), { status: 200, headers: scriptHeaders });
  if (action === "install" && import.meta.env.PROD && shouldCount(parsed.value.owner, context.request.headers.get("user-agent"))) {
    waitUntil(recordInstall(parsed.value));
  }
  return response;
}

/** Serves a machine-wide script, such as the update script on update.installer.dev. */
export function machineScriptResponse(context: APIContext, action: MachineAction): Response {
  const parsed = parseMachineScriptRequest({ action, platform: context.params.platform?.toLowerCase(), origin: siteOrigin(context.url) });
  if (!parsed.ok) {
    return new Response(errorScript(parsed.error), { status: 404, headers: scriptHeaders });
  }
  return new Response(generateMachineScript(parsed.value), { status: 200, headers: scriptHeaders });
}

/** Counts an install. Runs after the response; a failure only gets logged. */
async function recordInstall({ owner, repo, platform }: ScriptRequest): Promise<void> {
  const db = getStatsDatabase();
  if (!db) return;
  try {
    await countInstall(db, { owner, repo, platform });
  } catch (error) {
    console.error(`instl: could not count an install of ${owner}/${repo} (${platform})`, error);
  }
}
