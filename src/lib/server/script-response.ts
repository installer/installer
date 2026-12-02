import { waitUntil } from "@vercel/functions";
import type { APIContext } from "astro";
import { DATABASE_URL } from "astro:env/server";
import { errorScript, generateMachineScript, parseMachineScriptRequest, siteOrigin, type MachineAction } from "../instl";
import { repoScriptResponse, scriptHeaders, type ScriptRoute } from "../instl/response";
import { shouldCount } from "../stats";
import { recordInstall } from "../stats/record";

/**
 * Serves a generated install or uninstall script for a script route, and the
 * 404 page on a subdomain without repository scripts. Production answers
 * these routes from a function of their own (src/functions/script.ts); this
 * one serves development and any request that reaches the Astro function.
 */
export function scriptResponse(context: APIContext, route: ScriptRoute): Response | Promise<Response> {
  const { owner, repo, platform } = context.params;
  const result = repoScriptResponse(context.url, { owner, repo, platform }, route);
  if (!result) return context.rewrite("/404");
  if (result.install && DATABASE_URL && import.meta.env.PROD && shouldCount(result.install.owner, context.request.headers.get("user-agent"))) {
    waitUntil(recordInstall(DATABASE_URL, result.install));
  }
  return result.response;
}

/** Serves a machine-wide script, such as the update script on update.installer.dev. */
export function machineScriptResponse(context: APIContext, action: MachineAction): Response {
  const parsed = parseMachineScriptRequest({ action, platform: context.params.platform?.toLowerCase(), origin: siteOrigin(context.url) });
  if (!parsed.ok) {
    return new Response(errorScript(parsed.error), { status: 404, headers: scriptHeaders });
  }
  return new Response(generateMachineScript(parsed.value), { status: 200, headers: scriptHeaders });
}
