import { primaryOrigin, subdomainOrigin } from "./hosts";
import { scriptCommand, scriptQuery, scriptUrl } from "./urls";
import { platforms, scriptFile, type Action, type Platform, type ScriptPlatform } from "./request";

export interface PlatformCommand<P extends ScriptPlatform = ScriptPlatform> {
  platform: P;
  /** Display name: Linux, macOS, Windows, or macOS & Linux. */
  name: string;
  command: string;
  url: string;
}

export const platformNames: Record<ScriptPlatform, string> = { unix: "macOS & Linux", linux: "Linux", macos: "macOS", windows: "Windows" };

interface CommandOptions {
  origin?: string;
  action?: Action;
  verbose?: boolean;
  version?: string;
  match?: string;
}

/** The install (or uninstall) command for each of the platforms. Linux and macOS get the same command. */
export function commandsFor<P extends ScriptPlatform>(
  owner: string,
  repo: string,
  forPlatforms: readonly P[],
  { origin = primaryOrigin, action = "install", verbose = false, version, match }: CommandOptions = {},
): PlatformCommand<P>[] {
  return forPlatforms.map((platform) => {
    const request = { owner, repo, platform, action, verbose, origin, ...(version ? { version } : {}), ...(match ? { match } : {}) };
    return { platform, name: platformNames[platform], command: scriptCommand(request), url: scriptUrl(request) };
  });
}

/**
 * Roles of the parts of a command, so a page can color what a reader has to
 * recognize: the repository, the script file and every option that was set.
 */
export type CommandPartKind = "shell" | "origin" | "repo" | "platform" | "option";

export interface CommandPart {
  text: string;
  kind: CommandPartKind;
  /** The setting that produced an option part, such as "version", "match" or "INSTL_FORCE". */
  source?: string;
}

/** Install script settings that the script reads from its environment. */
export type ScriptEnv = [name: string, value: string][];

export interface ConfiguredCommand {
  owner: string;
  repo: string;
  platform: ScriptPlatform;
  action?: Action;
  verbose?: boolean;
  version?: string;
  match?: string;
  /** Variables set for the run, in the order given. */
  env?: ScriptEnv;
  origin?: string;
}

/**
 * The command for a configured install, split into parts. With no env it
 * reads the same as scriptCommand. Variables go in front of the shell that
 * runs the script, or into the PowerShell session before it.
 */
export function commandParts({ owner, repo, platform, action = "install", verbose = false, version, match, env = [], origin = primaryOrigin }: ConfiguredCommand): CommandPart[] {
  const uninstallHost = action === "uninstall" ? subdomainOrigin(origin, "un") : undefined;
  const url: CommandPart[] = uninstallHost
    ? [
        { text: "https://", kind: "origin" },
        { text: "un.", kind: "option", source: "action" },
        { text: `${uninstallHost.slice("https://un.".length)}/`, kind: "origin", source: "domain" },
      ]
    : [{ text: `${origin}/`, kind: "origin", source: "domain" }];
  url.push({ text: `${owner}/${repo}`, kind: "repo" }, { text: "/", kind: "origin" }, { text: scriptFile(platform), kind: "platform" });
  if (action === "uninstall" && !uninstallHost) url.push({ text: "/uninstall", kind: "option", source: "action" });
  else if (action === "install" && verbose) url.push({ text: "/verbose", kind: "option", source: "verbose" });
  // One part per option, each with the separator in front of it.
  const params = scriptQuery({ version, match: action === "install" ? match : undefined }).match(/[?&][^&]+/g) ?? [];
  for (const param of params) url.push({ text: param, kind: "option", source: param.slice(1, param.indexOf("=")) });
  // Quoted like quoteUrl, so the copied command reads the same as the script header.
  if (params.length > 0) {
    url.unshift({ text: '"', kind: "shell" });
    url.push({ text: '"', kind: "shell" });
  }

  if (platform === "windows") {
    const assignments = env.map(([name, value]): CommandPart => ({ text: `$env:${name} = '${value.replaceAll("'", "''")}'; `, kind: "option", source: name }));
    return [...assignments, { text: "irm ", kind: "shell" }, ...url, { text: " | iex", kind: "shell" }];
  }
  const assignments = env.map(([name, value]): CommandPart => ({ text: `${name}=${shellQuote(value)} `, kind: "option", source: name }));
  return [{ text: "curl -fsSL ", kind: "shell" }, ...url, { text: " | ", kind: "shell" }, ...assignments, { text: "sh", kind: "shell" }];
}

/** A value as one sh word, quoted only when it needs it, such as a path with a space. */
function shellQuote(value: string): string {
  return /^[A-Za-z0-9._/:+@%=-]+$/.test(value) ? value : `'${value.replaceAll("'", "'\\''")}'`;
}

export function joinParts(parts: CommandPart[]): string {
  return parts.map((part) => part.text).join("");
}

/** The command to run a script and the URL it fetches. */
export interface ScriptCommand {
  command: string;
  url: string;
}

/**
 * The body of GET /api/commands/{owner}/{repo}: every script command of a
 * repository, by action and operating system. Linux and macOS share theirs.
 */
export interface RepoCommands {
  repository: string;
  /** The pinned release tag, or null for the latest release. */
  version: string | null;
  install: Record<Platform, ScriptCommand>;
  uninstall: Record<Platform, ScriptCommand>;
}

/**
 * The install and uninstall commands of a repository for every platform.
 * Only the install commands pin a version: uninstalling removes whatever
 * version is installed.
 */
export function repoCommands(owner: string, repo: string, { origin = primaryOrigin, version }: { origin?: string; version?: string } = {}): RepoCommands {
  const byPlatform = (commands: PlatformCommand<Platform>[]) =>
    Object.fromEntries(commands.map(({ platform, command, url }) => [platform, { command, url }])) as Record<Platform, ScriptCommand>;
  return {
    repository: `${owner}/${repo}`,
    version: version ?? null,
    install: byPlatform(commandsFor(owner, repo, platforms, { origin, version })),
    uninstall: byPlatform(commandsFor(owner, repo, platforms, { origin, action: "uninstall" })),
  };
}
