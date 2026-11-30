import assetsAwk from "./templates/posix/assets.awk?raw";
import githubSh from "./templates/posix/github.sh?raw";
import hostSh from "./templates/posix/host.sh?raw";
import installSh from "./templates/posix/install.sh?raw";
import pathSh from "./templates/posix/path.sh?raw";
import releaseAwk from "./templates/posix/release.awk?raw";
import uiSh from "./templates/posix/ui.sh?raw";
import uninstallSh from "./templates/posix/uninstall.sh?raw";
import installPs1 from "./templates/powershell/install.ps1?raw";
import libPs1 from "./templates/powershell/lib.ps1?raw";
import uninstallPs1 from "./templates/powershell/uninstall.ps1?raw";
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

/** Generates the install or uninstall script for a validated request. */
export function generateScript(request: ScriptRequest): string {
  return request.platform === "windows" ? generatePowerShell(request) : generatePosix(request);
}

/** Wraps a value in single quotes for POSIX sh. */
function shQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

/** Wraps a value in single quotes for PowerShell. */
function psQuote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function slug({ owner, repo }: ScriptRequest): string {
  return `${owner}/${repo}`.toLowerCase();
}

function trimTemplate(source: string): string {
  return source.trim() + "\n";
}

function heredocFunction(name: string, body: string): string {
  return `${name}() {\n\tcat <<'INSTL_AWK'\n${body.trimEnd()}\nINSTL_AWK\n}\n`;
}

function header(request: ScriptRequest, comment: string): string {
  const { owner, repo, origin, action } = request;
  const lines = [
    `instl.sh ${action === "uninstall" ? "uninstaller" : "installer"} for github.com/${owner}/${repo}`,
    "",
    `  ${scriptCommand(request)}`,
    "",
    action === "uninstall"
      ? "Removes what the matching installer put on this machine."
      : `Installs ${request.version ? `release ${request.version}` : "the latest release"} for the current user, without admin rights.`,
    "This script was generated for this repository; read it before you run it.",
    `Docs: ${origin}/docs`,
    "Source: https://github.com/installer/installer",
  ];
  return lines.map((line) => (line ? `${comment} ${line}` : comment)).join("\n") + "\n";
}

function generatePosix(request: ScriptRequest): string {
  const { owner, repo, origin, verbose, version, action } = request;
  const config = [
    `INSTL_ORIGIN=${shQuote(origin)}`,
    `INSTL_OWNER=${shQuote(owner)}`,
    `INSTL_REPO=${shQuote(repo)}`,
    `INSTL_SLUG=${shQuote(slug(request))}`,
    `INSTL_VERSION="\${INSTL_VERSION:-${version ?? ""}}"`,
    `INSTL_VERBOSE="\${INSTL_VERBOSE:-${verbose ? 1 : 0}}"`,
  ].join("\n");

  const parts = [
    "#!/bin/sh\n#\n" + header(request, "#"),
    // zsh runs the script with POSIX semantics (word splitting, EXIT traps).
    '[ -n "${ZSH_VERSION:-}" ] && emulate sh\nset -eu\n',
    config + "\n",
    trimTemplate(uiSh),
    trimTemplate(hostSh),
  ];
  if (action === "install") {
    parts.push(
      trimTemplate(githubSh),
      trimTemplate(pathSh),
      heredocFunction("instl_awk_release", releaseAwk),
      heredocFunction("instl_awk_assets", assetsAwk),
      trimTemplate(installSh),
    );
  } else {
    parts.push(trimTemplate(uninstallSh));
  }
  // main runs last, so a download cut short never executes a partial script.
  parts.push('main "$@"\n');
  return parts.join("\n");
}

function generatePowerShell(request: ScriptRequest): string {
  const { owner, repo, origin, verbose, version, action } = request;
  const config = [
    `$InstlOrigin = ${psQuote(origin)}`,
    `$InstlOwner = ${psQuote(owner)}`,
    `$InstlRepo = ${psQuote(repo)}`,
    `$InstlSlug = ${psQuote(slug(request))}`,
    `$InstlVersion = if ($env:INSTL_VERSION) { $env:INSTL_VERSION } else { ${psQuote(version ?? "")} }`,
    `$InstlVerbose = if ($env:INSTL_VERBOSE) { $env:INSTL_VERBOSE -eq '1' } else { $${verbose ? "true" : "false"} }`,
  ]
    .map((line) => `    ${line}`)
    .join("\n");

  const body = [trimTemplate(libPs1), trimTemplate(action === "install" ? installPs1 : uninstallPs1)]
    .join("\n")
    .split("\n")
    .map((line) => (line ? `    ${line}` : line))
    .join("\n");

  // Everything runs inside one script block: `irm | iex` executes in the
  // caller's session, so the block keeps variables out of it, and the script
  // never calls `exit`, which would close the caller's window.
  return [
    "#\n" + header(request, "#").trimEnd(),
    "",
    "& {",
    "    Set-StrictMode -Version 3.0",
    "    $ErrorActionPreference = 'Stop'",
    "",
    config,
    "",
    body.trimEnd(),
    "",
    "    Invoke-Instl",
    "}",
    "",
  ].join("\n");
}

/**
 * A response body for requests that cannot produce a script. It stays safe
 * when piped into a shell: POSIX sh prints the message and exits non-zero,
 * PowerShell rejects the `>&2` redirection at parse time and runs nothing.
 */
export function errorScript(message: string): string {
  const clean = message.replace(/[^\x20-\x7e]/g, "?").slice(0, 300);
  return `printf '%s\\n' ${shQuote(`instl.sh: ${clean}`)} >&2; exit 1\n`;
}
