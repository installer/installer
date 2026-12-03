import assetsAwk from "./templates/posix/assets.awk?raw";
import githubSh from "./templates/posix/github.sh?raw";
import hostSh from "./templates/posix/host.sh?raw";
import installMainSh from "./templates/posix/install-main.sh?raw";
import installSh from "./templates/posix/install.sh?raw";
import pathSh from "./templates/posix/path.sh?raw";
import removeSh from "./templates/posix/remove.sh?raw";
import releaseAwk from "./templates/posix/release.awk?raw";
import uiSh from "./templates/posix/ui.sh?raw";
import uninstallSh from "./templates/posix/uninstall.sh?raw";
import updateSh from "./templates/posix/update.sh?raw";
import installMainPs1 from "./templates/powershell/install-main.ps1?raw";
import installPs1 from "./templates/powershell/install.ps1?raw";
import libPs1 from "./templates/powershell/lib.ps1?raw";
import removePs1 from "./templates/powershell/remove.ps1?raw";
import uninstallPs1 from "./templates/powershell/uninstall.ps1?raw";
import updatePs1 from "./templates/powershell/update.ps1?raw";
import type { MachineScriptRequest, ScriptPlatform, ScriptRequest } from "./request";
import { machineScriptCommand, scriptCommand } from "./urls";

/** Short commit hash and commit date of this build, set by the Vite config. */
declare const __INSTL_VERSION__: string;

/** Generates the install or uninstall script for a validated request. */
export function generateScript(request: ScriptRequest): string {
  const { owner, repo, origin, action, platform, version } = request;
  const head = header({
    title: `${action === "uninstall" ? "Uninstaller" : "Installer"} for github.com/${owner}/${repo}`,
    command: scriptCommand(request),
    purpose: [
      action === "uninstall"
        ? `This script removes ${owner}/${repo} from your home directory.`
        : `This script installs ${version ? `release ${version}` : "the latest release"} of ${owner}/${repo} into your home directory.`,
    ],
    disclaimer:
      action === "uninstall"
        ? [`installer.dev is not affiliated with the maintainers of ${owner}/${repo}`, "and is not responsible for their software."]
        : [
            `installer.dev only fetches a release that the maintainers of ${owner}/${repo}`,
            "published on GitHub. It is not affiliated with them, does not review",
            "their releases and is not responsible for their software.",
          ],
    platform,
    origin,
  });
  if (platform === "windows") {
    return powerShell(head, repoConfigPs(request), action === "install" ? [installPs1, installMainPs1] : [uninstallPs1]);
  }
  const windowsCommand = scriptCommand({ ...request, platform: "windows" });
  const templates = action === "install" ? [githubSh, pathSh, ...awkFunctions(), installSh, installMainSh] : [uninstallSh];
  return posix(head, repoConfigSh(request, windowsCommand), templates);
}

const machineScripts = {
  update: {
    title: "Updater for every installer.dev install",
    purpose: [
      "This script updates every installer.dev install in your home directory to its latest release.",
      "Pinned installs keep their version.",
    ],
    disclaimer: [
      "installer.dev only fetches releases that the maintainers of each project",
      "published on GitHub. It is not affiliated with them, does not review",
      "their releases and is not responsible for their software.",
    ],
    posix: [githubSh, pathSh, ...awkFunctions(), installSh, updateSh],
    powerShell: [installPs1, updatePs1],
  },
  remove: {
    title: "Remover for every installer.dev install",
    purpose: [
      "This script removes every installer.dev install from your home directory,",
      "with its command links and PATH lines. It asks first.",
    ],
    disclaimer: [
      "installer.dev is not affiliated with the projects it installs and is not",
      "responsible for their software.",
    ],
    posix: [removeSh],
    powerShell: [removePs1],
  },
};

/** Generates a script that acts on every install on the machine. */
export function generateMachineScript(request: MachineScriptRequest): string {
  const script = machineScripts[request.action];
  const head = header({
    title: script.title,
    command: machineScriptCommand(request),
    purpose: script.purpose,
    disclaimer: script.disclaimer,
    platform: request.platform,
    origin: request.origin,
  });
  if (request.platform === "windows") {
    return powerShell(head, machineConfigPs(request), script.powerShell);
  }
  const windowsCommand = machineScriptCommand({ ...request, platform: "windows" });
  return posix(head, machineConfigSh(request, windowsCommand), script.posix);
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

function awkFunctions(): string[] {
  return [heredocFunction("instl_awk_release", releaseAwk), heredocFunction("instl_awk_assets", assetsAwk)];
}

interface Header {
  title: string;
  command: string;
  purpose: string[];
  /** Says that installer.dev is not behind the installed software. */
  disclaimer: string[];
  platform: ScriptPlatform;
  origin: string;
}

// ASCII only: the header is read in terminals without UTF-8 and parsed by
// Windows PowerShell 5.1.
const banner = [
  "-".repeat(66),
  String.raw`   _ _  _ ____ ___ ____ _    _    ____ ____  ___  ____ _  _`,
  String.raw`   | |\ | [__   |  |__| |    |    |___ |__/  |  \ |___ |  |`,
  String.raw`   | | \| ___]  |  |  | |___ |___ |___ |  \ .|__/ |___  \/`,
];

/** The comment lines at the top of a script, without comment markers. */
function header({ title, command, purpose, disclaimer, platform, origin }: Header): string[] {
  const rights = platform === "windows" ? "admin rights" : "sudo";
  return [
    ...banner,
    "",
    `   Install scripts for GitHub releases      ${origin}`,
    "-".repeat(66),
    "",
    title,
    "",
    `  ${command}`,
    "",
    ...purpose,
    `It needs no ${rights} and touches nothing outside your user account.`,
    "",
    `Docs:   ${origin}/docs`,
    "Source: https://github.com/installer/installer",
    "",
    ...disclaimer,
    `Terms: ${origin}/terms`,
    "",
    `Version: ${__INSTL_VERSION__}`,
  ];
}

function comment(lines: string[], marker: string): string {
  return lines.map((line) => (line ? `${marker} ${line}` : marker)).join("\n") + "\n";
}

function repoConfigSh(request: ScriptRequest, windowsCommand: string): string[] {
  const { owner, repo, origin, verbose, version, match, action } = request;
  return [
    // Only installs record the origin, in the receipt.
    ...(action === "install" ? [`INSTL_ORIGIN=${shQuote(origin)}`] : []),
    `INSTL_OWNER=${shQuote(owner)}`,
    `INSTL_REPO=${shQuote(repo)}`,
    `INSTL_SLUG=${shQuote(slug(request))}`,
    `INSTL_VERSION="\${INSTL_VERSION:-${version ?? ""}}"`,
    ...(action === "install" ? [`INSTL_MATCH="\${INSTL_MATCH:-${match ?? ""}}"`] : []),
    `INSTL_VERBOSE="\${INSTL_VERBOSE:-${verbose ? 1 : 0}}"`,
    `instl_windows_command=${shQuote(windowsCommand)}`,
  ];
}

// The repository values start empty; the update sets them for each install.
function machineConfigSh({ origin, action }: MachineScriptRequest, windowsCommand: string): string[] {
  return [
    ...(action === "update" ? [`INSTL_ORIGIN=${shQuote(origin)}`, "INSTL_OWNER=''", "INSTL_REPO=''"] : []),
    "INSTL_SLUG=''",
    ...(action === "update" ? ["INSTL_VERSION=''", "INSTL_MATCH=''"] : []),
    'INSTL_VERBOSE="${INSTL_VERBOSE:-0}"',
    `instl_windows_command=${shQuote(windowsCommand)}`,
  ];
}

function posix(head: string[], config: string[], templates: string[]): string {
  return [
    "#!/bin/sh\n" + comment(head, "#"),
    // zsh runs the script with POSIX semantics (word splitting, EXIT traps).
    '[ -n "${ZSH_VERSION:-}" ] && emulate sh\nset -eu\n',
    config.join("\n") + "\n",
    trimTemplate(uiSh),
    trimTemplate(hostSh),
    ...templates.map(trimTemplate),
    // main runs last, so a download cut short never executes a partial script.
    'main "$@"\n',
  ].join("\n");
}

function repoConfigPs(request: ScriptRequest): string[] {
  const { owner, repo, origin, verbose, version, match, action } = request;
  return [
    `$InstlOrigin = ${psQuote(origin)}`,
    `$InstlOwner = ${psQuote(owner)}`,
    `$InstlRepo = ${psQuote(repo)}`,
    `$InstlSlug = ${psQuote(slug(request))}`,
    `$InstlVersion = if ($env:INSTL_VERSION) { $env:INSTL_VERSION } else { ${psQuote(version ?? "")} }`,
    ...(action === "install" ? [`$InstlMatch = if ($env:INSTL_MATCH) { $env:INSTL_MATCH } else { ${psQuote(match ?? "")} }`] : []),
    `$InstlVerbose = if ($env:INSTL_VERBOSE) { $env:INSTL_VERBOSE -eq '1' } else { $${verbose ? "true" : "false"} }`,
  ];
}

// The repository values start empty; the script sets them for each install.
function machineConfigPs({ origin }: MachineScriptRequest): string[] {
  return [
    `$InstlOrigin = ${psQuote(origin)}`,
    "$InstlOwner = ''",
    "$InstlRepo = ''",
    "$InstlSlug = ''",
    "$InstlVersion = ''",
    "$InstlMatch = ''",
    "$InstlVerbose = $env:INSTL_VERBOSE -eq '1'",
  ];
}

function powerShell(head: string[], config: string[], templates: string[]): string {
  const body = [libPs1, ...templates]
    .map(trimTemplate)
    .join("\n")
    .split("\n")
    .map((line) => (line ? `    ${line}` : line))
    .join("\n");

  // Everything runs inside one script block: `irm | iex` executes in the
  // caller's session, so the block keeps variables out of it, and the script
  // never calls `exit`, which would close the caller's window.
  return [
    comment(head, "#").trimEnd(),
    "",
    "& {",
    "    Set-StrictMode -Version 3.0",
    "    $ErrorActionPreference = 'Stop'",
    "",
    config.map((line) => `    ${line}`).join("\n"),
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
  return `printf '%s\\n' ${shQuote(`installer.dev: ${clean}`)} >&2; exit 1\n`;
}
