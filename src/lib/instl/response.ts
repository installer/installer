import { errorScript, generateScript } from "./generate";
import { siteOrigin, subdomainOfHost, subdomains } from "./hosts";
import { parseScriptRequest, type Action, type ScriptRequest } from "./request";

export const scriptHeaders = {
  "Content-Type": "text/plain; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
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
    origin: siteOrigin(url),
  });
  if (!parsed.ok) {
    return { response: new Response(errorScript(parsed.error), { status: 404, headers: scriptHeaders }) };
  }
  const response = new Response(generateScript(parsed.value), { status: 200, headers: scriptHeaders });
  return action === "install" ? { response, install: parsed.value } : { response };
}
