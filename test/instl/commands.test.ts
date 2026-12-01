import { describe, expect, it } from "vitest";
import { commandParts, joinParts, scriptCommand } from "../../src/lib/instl";

const base = { owner: "installer", repo: "demo", origin: "https://instl.sh" };

describe("commandParts", () => {
  it("reads like scriptCommand without variables", () => {
    for (const platform of ["linux", "macos", "windows"] as const) {
      const request = { ...base, platform, action: "install" as const, verbose: true, version: "v1.2.3" };
      expect(joinParts(commandParts(request))).toBe(scriptCommand(request));
    }
  });

  it("puts variables in front of sh, not curl", () => {
    const parts = commandParts({ ...base, platform: "linux", env: [["INSTL_FORCE", "1"], ["INSTL_MODIFY_PATH", "no"]] });
    expect(joinParts(parts)).toBe("curl -fsSL https://instl.sh/installer/demo/linux | INSTL_FORCE=1 INSTL_MODIFY_PATH=no sh");
  });

  it("sets variables in the PowerShell session first", () => {
    const parts = commandParts({ ...base, platform: "windows", env: [["INSTL_FORCE", "1"]] });
    expect(joinParts(parts)).toBe("$env:INSTL_FORCE = '1'; irm https://instl.sh/installer/demo/windows | iex");
  });

  it("tags each option with the setting that produced it", () => {
    const parts = commandParts({ ...base, platform: "macos", version: "v2", env: [["INSTL_FORCE", "1"]] });
    expect(parts.filter((part) => part.kind === "option").map((part) => part.source)).toEqual(["version", "INSTL_FORCE"]);
  });

  it("serves uninstall commands from un.instl.sh and flashes the subdomain", () => {
    const parts = commandParts({ ...base, platform: "linux", action: "uninstall" });
    expect(joinParts(parts)).toBe("curl -fsSL https://un.instl.sh/installer/demo/linux | sh");
    expect(parts.find((part) => part.source === "action")?.text).toBe("un.");
  });

  it("falls back to the /uninstall path where the origin has no subdomains", () => {
    const parts = commandParts({ ...base, origin: "http://localhost:4321", platform: "windows", action: "uninstall" });
    expect(joinParts(parts)).toBe("irm http://localhost:4321/installer/demo/windows/uninstall | iex");
  });
});
