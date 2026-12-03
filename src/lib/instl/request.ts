/** The operating systems a repository gets a command for. */
export const platforms = ["linux", "macos", "windows"] as const;

export type Platform = (typeof platforms)[number];

/**
 * What a script route serves. Linux and macOS share the POSIX script at
 * /install.sh, so a request for it is "unix": the server cannot tell the two
 * apart. The older routes /linux, /macos and /windows keep working.
 */
export const scriptPlatforms = ["unix", "linux", "macos", "windows"] as const;

export type ScriptPlatform = (typeof scriptPlatforms)[number];

/** The script platforms a page offers a command for, one per script file. */
export const commandPlatforms = ["unix", "windows"] as const satisfies readonly ScriptPlatform[];

export type CommandPlatform = (typeof commandPlatforms)[number];

/** The file name of a script in its URL. */
export type ScriptFile = "install.sh" | "install.ps1";

export function scriptFile(platform: ScriptPlatform): ScriptFile {
  return platform === "windows" ? "install.ps1" : "install.sh";
}

const scriptFilePlatforms: Record<ScriptFile, ScriptPlatform> = { "install.sh": "unix", "install.ps1": "windows" };

/**
 * Reads the last segment of a script URL: a script file, or a platform in
 * the older form. Case does not matter.
 */
export function parseScriptPlatform(segment: string): ScriptPlatform | undefined {
  const value = segment.toLowerCase();
  if (Object.hasOwn(scriptFilePlatforms, value)) return scriptFilePlatforms[value as ScriptFile];
  return isPlatform(value) ? value : undefined;
}

const unknownScript = (segment: string) => `unknown script "${segment}". Use install.sh on Linux and macOS, or install.ps1 on Windows.`;

export type Action = "install" | "uninstall";

/** A validated request for a generated script. */
export interface ScriptRequest {
  owner: string;
  repo: string;
  platform: ScriptPlatform;
  action: Action;
  verbose: boolean;
  /** Release tag to install instead of the latest release. */
  version?: string;
  /** Comma-separated terms that every name of the installed release file must contain. */
  match?: string;
  /** Base URL the script was served from, used in messages. */
  origin: string;
}

/** Scripts that act on every install on a machine instead of one repository. */
export type MachineAction = "update" | "remove";

/** A validated request for a machine-wide script. */
export interface MachineScriptRequest {
  action: MachineAction;
  platform: ScriptPlatform;
  /** Base URL of the site, used in messages and receipts. */
  origin: string;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

// GitHub's own rules: owners are 1-39 alphanumerics or single hyphens,
// repositories up to 100 characters of letters, digits, ".", "-" and "_".
const ownerPattern = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const repoPattern = /^[A-Za-z0-9._-]{1,100}$/;
// Tags may contain slashes ("cli/v1.2.0"). The set excludes every character
// with a meaning inside single-quoted shell or PowerShell strings.
const versionPattern = /^[A-Za-z0-9._+/-]{1,128}$/;
// Terms of a file name, separated by commas. The scripts accept the same
// characters, and none of them means anything inside a quoted URL or awk -v.
const matchPattern = /^(?=.{1,128}$)[A-Za-z0-9._+-]+(?:,[A-Za-z0-9._+-]+)*$/;

export function isPlatform(value: string): value is Platform {
  return (platforms as readonly string[]).includes(value);
}

export function isValidOwner(owner: string): boolean {
  return ownerPattern.test(owner);
}

export function isValidRepo(repo: string): boolean {
  return repoPattern.test(repo) && repo !== "." && repo !== "..";
}

export function isValidVersion(version: string): boolean {
  return versionPattern.test(version) && !version.includes("..");
}

export function isValidMatch(match: string): boolean {
  return matchPattern.test(match);
}

export interface RawScriptRequest {
  owner: string | undefined;
  repo: string | undefined;
  platform: string | undefined;
  action?: Action;
  verbose?: boolean;
  version?: string | null;
  match?: string | null;
  origin: string;
}

/** Validates route parameters into a request every generator can trust. */
export function parseScriptRequest(raw: RawScriptRequest): ParseResult<ScriptRequest> {
  const { owner = "", repo = "" } = raw;
  const platform = parseScriptPlatform(raw.platform ?? "");
  if (!platform) return { ok: false, error: unknownScript(raw.platform ?? "") };
  if (!isValidOwner(owner) || !isValidRepo(repo)) {
    return { ok: false, error: `"${owner}/${repo}" is not a valid GitHub repository name.` };
  }
  const version = raw.version?.trim();
  if (version && version !== "latest" && !isValidVersion(version)) {
    return { ok: false, error: `"${version}" is not a valid release tag.` };
  }
  const match = raw.match?.trim();
  if (match && !isValidMatch(match)) {
    return { ok: false, error: `"${match}" is not a valid file match. Use letters, digits and . _ + -, with commas between terms.` };
  }
  return {
    ok: true,
    value: {
      owner,
      repo,
      platform,
      action: raw.action ?? "install",
      verbose: raw.verbose ?? false,
      ...(version && version !== "latest" ? { version } : {}),
      ...(match ? { match } : {}),
      origin: raw.origin,
    },
  };
}

/** Validates the platform of a machine-wide script request. */
export function parseMachineScriptRequest(raw: { action: MachineAction; platform: string | undefined; origin: string }): ParseResult<MachineScriptRequest> {
  const platform = parseScriptPlatform(raw.platform ?? "");
  if (!platform) return { ok: false, error: unknownScript(raw.platform ?? "") };
  return { ok: true, value: { action: raw.action, platform, origin: raw.origin } };
}
