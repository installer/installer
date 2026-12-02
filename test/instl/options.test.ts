import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { environmentVariables, scriptOptions } from "../../src/lib/instl";

const templates = join(import.meta.dirname, "../../src/lib/instl/templates");

/** The variables the scripts set for themselves, which are not options. */
const internal = ["INSTL_OWNER", "INSTL_REPO", "INSTL_SLUG", "INSTL_ORIGIN", "INSTL_PATH_REFRESH"];

function templateVariables(): Set<string> {
  const names = new Set<string>();
  for (const entry of readdirSync(templates, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const text = readFileSync(join(entry.parentPath, entry.name), "utf8");
    for (const [name] of text.matchAll(/\bINSTL_[A-Z]+(?:_[A-Z]+)*\b/g)) names.add(name);
  }
  return names;
}

describe("environmentVariables", () => {
  it("lists every INSTL_ variable the templates read, except their own", () => {
    const listed = environmentVariables.map((v) => v.name).filter((name) => name.startsWith("INSTL_"));
    expect([...templateVariables()].filter((name) => !internal.includes(name)).sort()).toEqual(listed.sort());
  });

  it("matches the table in the configuration docs, in its order", () => {
    const docs = readFileSync(join(import.meta.dirname, "../../src/content/docs/configuration.mdx"), "utf8");
    const table = docs.slice(docs.indexOf("## Environment variables"));
    const documented = [...table.matchAll(/^\| (`[A-Z_]+`(?:, `[A-Z_]+`)*) \|/gm)].flatMap(([, cell]) => [...cell!.matchAll(/`([A-Z_]+)`/g)].map(([, name]) => name));
    expect(documented).toEqual(environmentVariables.map((v) => v.name));
  });

  it("offers a default only from its accepted values", () => {
    for (const v of environmentVariables) {
      if (v.values && v.default !== null) expect(v.values).toContain(v.default);
    }
  });
});

describe("scriptOptions", () => {
  it("builds the script URL templates of production", () => {
    expect(scriptOptions("https://installer.dev").scripts).toEqual({
      install: "https://installer.dev/{owner}/{repo}/{script}",
      installVerbose: "https://installer.dev/{owner}/{repo}/{script}/verbose",
      uninstall: "https://un.installer.dev/{owner}/{repo}/{script}",
      update: "https://update.installer.dev/{script}",
      remove: "https://un.installer.dev/{script}",
    });
  });

  it("names the script file of every platform", () => {
    expect(scriptOptions("https://installer.dev").scriptFiles).toEqual({ linux: "install.sh", macos: "install.sh", windows: "install.ps1" });
  });

  it("falls back to the uninstall path where the origin has no subdomains", () => {
    expect(scriptOptions("http://localhost:4321").scripts.uninstall).toBe("http://localhost:4321/{owner}/{repo}/{script}/uninstall");
  });
});
