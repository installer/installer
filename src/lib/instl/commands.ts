import { primaryOrigin, subdomainOrigin } from "./hosts";
import { scriptCommand, scriptUrl } from "./urls";
import type { Action, Platform } from "./request";

export interface PlatformCommand {
  platform: Platform;
  /** Display name: Linux, macOS, Windows. */
  name: string;
  command: string;
  url: string;
}

export const platformNames: Record<Platform, string> = { linux: "Linux", macos: "macOS", windows: "Windows" };

interface CommandOptions {
  origin?: string;
  action?: Action;
  verbose?: boolean;
  version?: string;
}

/** The install (or uninstall) command for every platform. */
export function commandsFor(owner: string, repo: string, { origin = primaryOrigin, action = "install", verbose = false, version }: CommandOptions = {}): PlatformCommand[] {
  return (["linux", "macos", "windows"] as const).map((platform) => {
    const request = { owner, repo, platform, action, verbose, origin, ...(version ? { version } : {}) };
    return { platform, name: platformNames[platform], command: scriptCommand(request), url: scriptUrl(request) };
  });
}

/**
 * Roles of the parts of a command, so a page can color what a reader has to
 * recognize: the repository, the platform and every option that was set.
 */
export type CommandPartKind = "shell" | "origin" | "repo" | "platform" | "option";

export interface CommandPart {
  text: string;
  kind: CommandPartKind;
  /** The setting that produced an option part, such as "version" or "INSTL_FORCE". */
  source?: string;
}

/** Install script settings that the script reads from its environment. */
export type ScriptEnv = [name: string, value: string][];

export interface ConfiguredCommand {
  owner: string;
  repo: string;
  platform: Platform;
  action?: Action;
  verbose?: boolean;
  version?: string;
  /** Variables set for the run, in the order given. */
  env?: ScriptEnv;
  origin?: string;
}

/**
 * The command for a configured install, split into parts. With no env it
 * reads the same as scriptCommand. Variables go in front of the shell that
 * runs the script, or into the PowerShell session before it.
 */
export function commandParts({ owner, repo, platform, action = "install", verbose = false, version, env = [], origin = primaryOrigin }: ConfiguredCommand): CommandPart[] {
  const uninstallHost = action === "uninstall" ? subdomainOrigin(origin, "uninstall") : undefined;
  const url: CommandPart[] = uninstallHost
    ? [
        { text: "https://", kind: "origin" },
        { text: "uninstall.", kind: "option", source: "action" },
        { text: `${uninstallHost.slice("https://uninstall.".length)}/`, kind: "origin", source: "domain" },
      ]
    : [{ text: `${origin}/`, kind: "origin", source: "domain" }];
  url.push({ text: `${owner}/${repo}`, kind: "repo" }, { text: "/", kind: "origin" }, { text: platform, kind: "platform" });
  if (action === "uninstall" && !uninstallHost) url.push({ text: "/uninstall", kind: "option", source: "action" });
  else if (action === "install" && verbose) url.push({ text: "/verbose", kind: "option", source: "verbose" });
  if (version) url.push({ text: `?version=${encodeURIComponent(version)}`, kind: "option", source: "version" });

  if (platform === "windows") {
    const assignments = env.map(([name, value]): CommandPart => ({ text: `$env:${name} = '${value}'; `, kind: "option", source: name }));
    return [...assignments, { text: "irm ", kind: "shell" }, ...url, { text: " | iex", kind: "shell" }];
  }
  const assignments = env.map(([name, value]): CommandPart => ({ text: `${name}=${value} `, kind: "option", source: name }));
  return [{ text: "curl -fsSL ", kind: "shell" }, ...url, { text: " | ", kind: "shell" }, ...assignments, { text: "sh", kind: "shell" }];
}

export function joinParts(parts: CommandPart[]): string {
  return parts.map((part) => part.text).join("");
}
