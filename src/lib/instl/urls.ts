import { primaryOrigin, subdomainOrigin } from "./hosts";
import { scriptFile, type MachineScriptRequest, type ScriptRequest } from "./request";

/** The command a reader runs for this script, shown in its header. */
export function scriptCommand(request: ScriptRequest): string {
  const url = scriptUrl(request);
  return request.platform === "windows" ? `irm ${url} | iex` : `curl -fsSL ${url} | sh`;
}

/**
 * The URL of a script. It names the script file, also for a request that came
 * in on an older /linux, /macos or /windows route. Uninstall scripts use the
 * uninstall subdomain where the origin has one, and the /uninstall path
 * everywhere else.
 */
export function scriptUrl({ origin, owner, repo, platform, action, verbose, version }: ScriptRequest): string {
  const query = version ? `?version=${encodeURIComponent(version)}` : "";
  const file = scriptFile(platform);
  if (action === "uninstall") {
    const host = subdomainOrigin(origin, "un");
    return host ? `${host}/${owner}/${repo}/${file}${query}` : `${origin}/${owner}/${repo}/${file}/uninstall${query}`;
  }
  return `${origin}/${owner}/${repo}/${file}${verbose ? "/verbose" : ""}${query}`;
}

/**
 * The URL of a machine-wide script: update.installer.dev/install.sh, or
 * un.installer.dev/install.sh to remove everything. Only production has
 * these subdomains, so other origins show the primary domain's URL.
 */
export function machineScriptUrl({ origin, action, platform }: MachineScriptRequest): string {
  const subdomain = action === "update" ? "update" : "un";
  return `${subdomainOrigin(origin, subdomain) ?? subdomainOrigin(primaryOrigin, subdomain)}/${scriptFile(platform)}`;
}

/** The command a reader runs for a machine-wide script. */
export function machineScriptCommand(request: MachineScriptRequest): string {
  const url = machineScriptUrl(request);
  return request.platform === "windows" ? `irm ${url} | iex` : `curl -fsSL ${url} | sh`;
}
