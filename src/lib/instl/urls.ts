import { scriptHostOrigin, scriptHosts } from "./hosts";
import type { MachineScriptRequest, ScriptRequest } from "./request";

/** The command a reader runs for this script, shown in its header. */
export function scriptCommand(request: ScriptRequest): string {
  const url = scriptUrl(request);
  return request.platform === "windows" ? `irm ${url} | iex` : `curl -fsSL ${url} | sh`;
}

/**
 * The URL of a script. Uninstall scripts use un.instl.sh where the origin has
 * subdomains, and the /uninstall path everywhere else.
 */
export function scriptUrl({ origin, owner, repo, platform, action, verbose, version }: ScriptRequest): string {
  const query = version ? `?version=${encodeURIComponent(version)}` : "";
  if (action === "uninstall") {
    const host = scriptHostOrigin(origin, "uninstall");
    return host ? `${host}/${owner}/${repo}/${platform}${query}` : `${origin}/${owner}/${repo}/${platform}/uninstall${query}`;
  }
  return `${origin}/${owner}/${repo}/${platform}${verbose ? "/verbose" : ""}${query}`;
}

/**
 * The URL of a machine-wide script. Only production has the subdomains that
 * serve these, so every origin shows the production URL.
 */
export function machineScriptUrl({ action, platform }: MachineScriptRequest): string {
  return `https://${scriptHosts[action].host}/${platform}`;
}

/** The command a reader runs for a machine-wide script. */
export function machineScriptCommand(request: MachineScriptRequest): string {
  const url = machineScriptUrl(request);
  return request.platform === "windows" ? `irm ${url} | iex` : `curl -fsSL ${url} | sh`;
}
