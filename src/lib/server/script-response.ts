import { waitUntil } from "@vercel/functions";
import type { APIContext } from "astro";
import { errorScript, generateMachineScript, generateScript, parseMachineScriptRequest, parseScriptRequest, scriptOfHost, siteOrigin, type Action, type MachineAction, type ScriptRequest } from "../instl";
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
 * Serves a generated install or uninstall script for a script route. On
 * un.instl.sh every script route serves the uninstall script.
 */
export function scriptResponse(context: APIContext, route: ScriptRoute): Response {
  const { owner, repo, platform } = context.params;
  const action = scriptOfHost(context.url.hostname) === "uninstall" ? "uninstall" : route.action;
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

/** Serves a machine-wide script, such as the update script on update.instl.sh. */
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
