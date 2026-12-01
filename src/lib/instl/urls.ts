import { primaryOrigin, subdomainOrigin } from "./hosts";
import type { MachineScriptRequest, ScriptRequest } from "./request";

/** The command a reader runs for this script, shown in its header. */
export function scriptCommand(request: ScriptRequest): string {
  const url = scriptUrl(request);
  return request.platform === "windows" ? `irm ${url} | iex` : `curl -fsSL ${url} | sh`;
}

/**
 * The URL of a script. Uninstall scripts use the uninstall subdomain where the
 * origin has one, and the /uninstall path everywhere else.
 */
export function scriptUrl({ origin, owner, repo, platform, action, verbose, version }: ScriptRequest): string {
  const query = version ? `?version=${encodeURIComponent(version)}` : "";
  if (action === "uninstall") {
    const host = subdomainOrigin(origin, "uninstall");
    return host ? `${host}/${owner}/${repo}/${platform}${query}` : `${origin}/${owner}/${repo}/${platform}/uninstall${query}`;
  }
  return `${origin}/${owner}/${repo}/${platform}${verbose ? "/verbose" : ""}${query}`;
}

/**
 * The URL of a machine-wide script: update.installer.dev/PLATFORM, or
 * uninstall.installer.dev/PLATFORM to remove everything. Only production has
 * these subdomains, so other origins show the primary domain's URL.
 */
export function machineScriptUrl({ origin, action, platform }: MachineScriptRequest): string {
  const subdomain = action === "update" ? "update" : "uninstall";
  return `${subdomainOrigin(origin, subdomain) ?? subdomainOrigin(primaryOrigin, subdomain)}/${platform}`;
}

/** The command a reader runs for a machine-wide script. */
export function machineScriptCommand(request: MachineScriptRequest): string {
  const url = machineScriptUrl(request);
  return request.platform === "windows" ? `irm ${url} | iex` : `curl -fsSL ${url} | sh`;
}
