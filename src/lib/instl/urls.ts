import { scriptHostOrigin } from "./hosts";
import type { ScriptRequest } from "./request";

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
