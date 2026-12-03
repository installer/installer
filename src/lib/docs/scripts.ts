import { generateMachineScript, generateScript, type ScriptPlatform } from "../instl";

/** A script endpoint as the docs sidebar lists it under "Scripts". */
export interface ScriptEndpoint {
  name: string;
  /** Id of the docs page that documents the script. */
  page: string;
  /** Heading on that page, when the script shares the page with another one. */
  anchor?: string;
  /** Line counts of the generated scripts, as `wc -l` reports them. */
  lines: Record<"unix" | "windows", number>;
}

const origin = "https://installer.dev";

function repoScript(action: "install" | "uninstall", platform: ScriptPlatform): string {
  return generateScript({ owner: "installer", repo: "demo", platform, action, verbose: false, origin });
}

function machineScript(action: "update" | "remove", platform: ScriptPlatform): string {
  return generateMachineScript({ action, platform, origin });
}

function countLines(script: (platform: ScriptPlatform) => string): ScriptEndpoint["lines"] {
  const count = (text: string) => text.match(/\n/g)?.length ?? 0;
  return { unix: count(script("unix")), windows: count(script("windows")) };
}

/** Every documented script endpoint, in the order a project goes through them. */
export const scriptEndpoints: ScriptEndpoint[] = [
  { name: "Install", page: "how-it-works", anchor: "what-the-script-does", lines: countLines((p) => repoScript("install", p)) },
  { name: "Update", page: "update", lines: countLines((p) => machineScript("update", p)) },
  { name: "Uninstall", page: "uninstall", lines: countLines((p) => repoScript("uninstall", p)) },
  { name: "Remove all", page: "uninstall", anchor: "remove-everything", lines: countLines((p) => machineScript("remove", p)) },
];

/** The sidebar link of an endpoint. */
export function scriptEndpointHref({ page, anchor }: ScriptEndpoint): string {
  const path = page === "index" ? "/docs" : `/docs/${page}`;
  return anchor ? `${path}#${anchor}` : path;
}

/**
 * Pages that belong to one script alone. The sidebar lists them only under
 * "Scripts", so they do not appear twice.
 */
export const scriptPages: ReadonlySet<string> = new Set(scriptEndpoints.filter((endpoint) => !endpoint.anchor).map((endpoint) => endpoint.page));
