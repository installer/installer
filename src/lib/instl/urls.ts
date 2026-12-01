import type { ScriptRequest } from "./request";

/** The command a reader runs for this script, shown in its header. */
export function scriptCommand(request: ScriptRequest): string {
  const url = scriptUrl(request);
  return request.platform === "windows" ? `irm ${url} | iex` : `curl -fsSL ${url} | sh`;
}

export function scriptUrl({ origin, owner, repo, platform, action, verbose, version }: ScriptRequest): string {
  const suffix = action === "uninstall" ? "/uninstall" : verbose ? "/verbose" : "";
  const query = version ? `?version=${encodeURIComponent(version)}` : "";
  return `${origin}/${owner}/${repo}/${platform}${suffix}${query}`;
}
