/** Platforms with a script route. Linux and macOS share the POSIX script. */
export const platforms = ["linux", "macos", "windows"] as const;

export type Platform = (typeof platforms)[number];

export type Action = "install" | "uninstall";

/** A validated request for a generated script. */
export interface ScriptRequest {
  owner: string;
  repo: string;
  platform: Platform;
  action: Action;
  verbose: boolean;
  /** Release tag to install instead of the latest release. */
  version?: string;
  /** Base URL the script was served from, used in messages. */
  origin: string;
}

/** Scripts that act on every install on a machine instead of one repository. */
export type MachineAction = "update" | "remove";

/** A validated request for a machine-wide script. */
export interface MachineScriptRequest {
  action: MachineAction;
  platform: Platform;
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

export interface RawScriptRequest {
  owner: string | undefined;
  repo: string | undefined;
  platform: string | undefined;
  action?: Action;
  verbose?: boolean;
  version?: string | null;
  origin: string;
}

/** Validates route parameters into a request every generator can trust. */
export function parseScriptRequest(raw: RawScriptRequest): ParseResult<ScriptRequest> {
  const { owner = "", repo = "", platform = "" } = raw;
  if (!isPlatform(platform)) {
    return { ok: false, error: `unknown platform "${platform}". Use linux, macos or windows.` };
  }
  if (!isValidOwner(owner) || !isValidRepo(repo)) {
    return { ok: false, error: `"${owner}/${repo}" is not a valid GitHub repository name.` };
  }
  const version = raw.version?.trim();
  if (version && version !== "latest" && !isValidVersion(version)) {
    return { ok: false, error: `"${version}" is not a valid release tag.` };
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
      origin: raw.origin,
    },
  };
}

/** Validates the platform of a machine-wide script request. */
export function parseMachineScriptRequest(raw: { action: MachineAction; platform: string | undefined; origin: string }): ParseResult<MachineScriptRequest> {
  const platform = raw.platform ?? "";
  if (!isPlatform(platform)) {
    return { ok: false, error: `unknown platform "${platform}". Use linux, macos or windows.` };
  }
  return { ok: true, value: { action: raw.action, platform, origin: raw.origin } };
}
