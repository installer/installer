import { errorScript, generateMachineScript, generateScript } from "./generate";
import { siteOrigin, subdomainOfHost, subdomains } from "./hosts";
import { parseMachineScriptRequest, parseScriptRequest, type Action, type ScriptRequest } from "./request";

// READMEs across GitHub link the script URLs, so search engines find them.
// The repository page is the result a search should land on, not the script.
export const scriptHeaders = {
  "Content-Type": "text/plain; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex",
};

/** What a script route serves on a host without a script subdomain. */
export interface ScriptRoute {
  action: Action;
  verbose: boolean;
}

export interface RepoScriptParams {
  owner: string | undefined;
  repo: string | undefined;
  platform: string | undefined;
}

export interface RepoScriptResult {
  response: Response;
  /** The request behind a served install script. The caller counts it. */
  install?: ScriptRequest;
}

/**
 * Builds the response of a repository script route from web standards alone,
 * so the Astro route and the edge function answer alike. On the uninstall
 * subdomain every script route serves the uninstall script. Returns undefined
 * on a subdomain without repository scripts.
 */
export function repoScriptResponse(url: URL, params: RepoScriptParams, route: ScriptRoute): RepoScriptResult | undefined {
  const subdomain = subdomainOfHost(url.hostname);
  const action = subdomain ? subdomains[subdomain].repo : route.action;
  if (!action) return undefined;
  const parsed = parseScriptRequest({
    owner: params.owner,
    repo: params.repo,
    platform: params.platform?.toLowerCase(),
    action,
    verbose: route.verbose,
    version: url.searchParams.get("version"),
    match: url.searchParams.get("match"),
    origin: siteOrigin(url),
  });
  if (!parsed.ok) {
    return { response: new Response(errorScript(parsed.error), { status: 404, headers: scriptHeaders }) };
  }
  const response = new Response(generateScript(parsed.value), { status: 200, headers: scriptHeaders });
  return action === "install" ? { response, install: parsed.value } : { response };
}

/**
 * Builds the response of a machine-wide script route, such as the update
 * script on update.installer.dev/install.sh. Returns undefined on a host without
 * machine-wide scripts.
 */
export function machineScriptResponse(url: URL, platform: string | undefined): Response | undefined {
  const subdomain = subdomainOfHost(url.hostname);
  const action = subdomain && subdomains[subdomain].machine;
  if (!action) return undefined;
  const parsed = parseMachineScriptRequest({ action, platform: platform?.toLowerCase(), origin: siteOrigin(url) });
  if (!parsed.ok) {
    return new Response(errorScript(parsed.error), { status: 404, headers: scriptHeaders });
  }
  return new Response(generateMachineScript(parsed.value), { status: 200, headers: scriptHeaders });
}
