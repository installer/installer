import { describe, expect, it } from "vitest";
import { commandParts, joinParts, scriptCommand } from "../../src/lib/instl";

const base = { owner: "installer", repo: "demo", origin: "https://installer.dev" };

describe("commandParts", () => {
  it("reads like scriptCommand without variables", () => {
    for (const platform of ["linux", "macos", "windows"] as const) {
      const request = { ...base, platform, action: "install" as const, verbose: true, version: "v1.2.3" };
      expect(joinParts(commandParts(request))).toBe(scriptCommand(request));
    }
  });

  it("puts variables in front of sh, not curl", () => {
    const parts = commandParts({ ...base, platform: "linux", env: [["INSTL_FORCE", "1"], ["INSTL_MODIFY_PATH", "no"]] });
    expect(joinParts(parts)).toBe("curl -fsSL https://installer.dev/installer/demo/linux | INSTL_FORCE=1 INSTL_MODIFY_PATH=no sh");
  });

  it("sets variables in the PowerShell session first", () => {
    const parts = commandParts({ ...base, platform: "windows", env: [["INSTL_FORCE", "1"]] });
    expect(joinParts(parts)).toBe("$env:INSTL_FORCE = '1'; irm https://installer.dev/installer/demo/windows | iex");
  });

  it("tags each option with the setting that produced it", () => {
    const parts = commandParts({ ...base, platform: "macos", version: "v2", env: [["INSTL_FORCE", "1"]] });
    expect(parts.filter((part) => part.kind === "option").map((part) => part.source)).toEqual(["version", "INSTL_FORCE"]);
  });

  it("serves uninstall commands from the uninstall subdomain and flashes it", () => {
    const parts = commandParts({ ...base, platform: "linux", action: "uninstall" });
    expect(joinParts(parts)).toBe("curl -fsSL https://uninstall.installer.dev/installer/demo/linux | sh");
    expect(parts.find((part) => part.source === "action")?.text).toBe("uninstall.");
  });

  it("builds every command on the short domain too", () => {
    expect(joinParts(commandParts({ ...base, origin: "https://instl.sh", platform: "macos" }))).toBe("curl -fsSL https://instl.sh/installer/demo/macos | sh");
    const parts = commandParts({ ...base, origin: "https://instl.sh", platform: "windows", action: "uninstall" });
    expect(joinParts(parts)).toBe("irm https://uninstall.instl.sh/installer/demo/windows | iex");
    expect(parts.filter((part) => part.source === "domain").map((part) => part.text)).toEqual(["instl.sh/"]);
  });

  it("falls back to the /uninstall path where the origin has no subdomains", () => {
    const parts = commandParts({ ...base, origin: "http://localhost:4321", platform: "windows", action: "uninstall" });
    expect(joinParts(parts)).toBe("irm http://localhost:4321/installer/demo/windows/uninstall | iex");
  });
});
