import { domains } from "./hosts";
import { platforms, scriptFile, type Platform, type ScriptFile } from "./request";
import { machineScriptUrl, scriptUrl } from "./urls";

/** An environment variable the generated scripts read at run time. */
export interface EnvironmentVariable {
  name: string;
  /** The value the scripts assume when the variable is unset, or null when there is none or it depends on the machine. */
  default: string | null;
  /** The values the scripts accept, or null for free text such as a path or a token. */
  values: string[] | null;
  /** Platforms whose script reads the variable. */
  platforms: Platform[];
  description: string;
}

const flag = ["0", "1"];
const unix: Platform[] = ["linux", "macos"];

/**
 * Every variable a user can set for the scripts, in the order of the table in
 * the configuration docs. The scripts set further INSTL_* variables for
 * themselves; those are not options.
 */
export const environmentVariables: EnvironmentVariable[] = [
  { name: "INSTL_VERSION", default: "latest", values: null, platforms: [...platforms], description: "Release tag to install. Overrides the version query parameter." },
  {
    name: "INSTL_MATCH",
    default: null,
    values: null,
    platforms: [...platforms],
    description: "Comma-separated terms that the release file name must all contain, ignoring case, such as musl. Overrides the match query parameter. Updates keep it.",
  },
  { name: "INSTL_VERBOSE", default: "0", values: flag, platforms: [...platforms], description: "1 prints every decision, like the /verbose URL." },
  { name: "INSTL_HOME", default: null, values: null, platforms: [...platforms], description: "Directory for the installed files, as an absolute path. The default depends on the platform." },
  { name: "INSTL_BIN_DIR", default: null, values: null, platforms: unix, description: "Directory for the command links, as an absolute path. The default depends on the platform." },
  {
    name: "INSTL_MODIFY_PATH",
    default: null,
    values: ["all", "current", "no"],
    platforms: [...platforms],
    description: "Which shells get the bin directory on their PATH. Unset, the script asks, or uses current without a terminal. On Windows, all and current both mean yes.",
  },
  { name: "INSTL_FORCE", default: "0", values: flag, platforms: [...platforms], description: "1 reinstalls the same version, and replaces conflicting commands and an install directory without a receipt." },
  { name: "INSTL_REQUIRE_CHECKSUM", default: "0", values: flag, platforms: [...platforms], description: "1 refuses releases without a checksum." },
  { name: "INSTL_YES", default: "0", values: flag, platforms: [...platforms], description: "1 lets the script that removes every install remove without asking." },
  { name: "GITHUB_TOKEN", default: null, values: null, platforms: [...platforms], description: "Token for the GitHub API, to raise the rate limit." },
  { name: "GH_TOKEN", default: null, values: null, platforms: [...platforms], description: "Read when GITHUB_TOKEN is unset." },
  { name: "NO_COLOR", default: null, values: null, platforms: [...platforms], description: "Any value disables colors." },
  { name: "FORCE_COLOR", default: null, values: null, platforms: [...platforms], description: "Any value other than 0 enables colors when the output is not a terminal." },
  { name: "CI", default: null, values: null, platforms: [...platforms], description: "Set by CI systems. Disables the PATH question." },
  { name: "GITHUB_PATH", default: null, values: null, platforms: [...platforms], description: "Set by GitHub Actions. The script appends the bin directory, so later steps find the commands." },
];

/** A query parameter of the repository script URLs. */
export interface QueryParameter {
  name: string;
  /** The value assumed when the parameter is missing, or null. */
  default: string | null;
  description: string;
}

export const queryParameters: QueryParameter[] = [
  { name: "version", default: null, description: "Release tag to install instead of the latest release. INSTL_VERSION overrides it." },
  {
    name: "match",
    default: null,
    description: "Comma-separated terms that the release file name must all contain, ignoring case, such as musl. Picks one build among several for the same machine. INSTL_MATCH overrides it.",
  },
];

/** The body of GET /api/options: what a tool needs to build and configure install commands. */
export interface ScriptOptions {
  domains: string[];
  platforms: Platform[];
  /** The script file for each platform: install.sh for Linux and macOS, install.ps1 for Windows. */
  scriptFiles: Record<Platform, ScriptFile>;
  /** URL templates with {owner}, {repo} and {script} in braces. {script} is one of scriptFiles. */
  scripts: {
    install: string;
    installVerbose: string;
    uninstall: string;
    update: string;
    remove: string;
  };
  parameters: QueryParameter[];
  environment: EnvironmentVariable[];
}

// Builds URL templates with the same functions that build real URLs, so the
// two cannot drift apart. The braces only ever reach the URL as text.
const scriptTemplate = (url: string) => url.replace("/install.sh", "/{script}");

/** The script options for scripts served from `origin`. */
export function scriptOptions(origin: string): ScriptOptions {
  const repoScript = { owner: "{owner}", repo: "{repo}", platform: "unix", origin, verbose: false } as const;
  return {
    domains: [...domains],
    platforms: [...platforms],
    scriptFiles: Object.fromEntries(platforms.map((platform) => [platform, scriptFile(platform)])) as Record<Platform, ScriptFile>,
    scripts: {
      install: scriptTemplate(scriptUrl({ ...repoScript, action: "install" })),
      installVerbose: scriptTemplate(scriptUrl({ ...repoScript, action: "install", verbose: true })),
      uninstall: scriptTemplate(scriptUrl({ ...repoScript, action: "uninstall" })),
      update: scriptTemplate(machineScriptUrl({ action: "update", platform: "unix", origin })),
      remove: scriptTemplate(machineScriptUrl({ action: "remove", platform: "unix", origin })),
    },
    parameters: queryParameters,
    environment: environmentVariables,
  };
}
