import { describe, expect, it } from "vitest";
import { commandParts, joinParts, repoCommands, scriptCommand } from "../../src/lib/instl";

const base = { owner: "installer", repo: "demo", origin: "https://installer.dev" };

describe("commandParts", () => {
  it("reads like scriptCommand without variables", () => {
    for (const platform of ["unix", "linux", "macos", "windows"] as const) {
      const request = { ...base, platform, action: "install" as const, verbose: true, version: "v1.2.3", match: "musl" };
      expect(joinParts(commandParts(request))).toBe(scriptCommand(request));
    }
  });

  it("puts variables in front of sh, not curl", () => {
    const parts = commandParts({ ...base, platform: "linux", env: [["INSTL_FORCE", "1"], ["INSTL_MODIFY_PATH", "no"]] });
    expect(joinParts(parts)).toBe("curl -fsSL https://installer.dev/installer/demo/install.sh | INSTL_FORCE=1 INSTL_MODIFY_PATH=no sh");
  });

  it("quotes values that are not one plain word", () => {
    const linux = commandParts({ ...base, platform: "linux", env: [["INSTL_HOME", "/opt/my tools"], ["INSTL_BIN_DIR", "/it's"]] });
    expect(joinParts(linux)).toBe("curl -fsSL https://installer.dev/installer/demo/install.sh | INSTL_HOME='/opt/my tools' INSTL_BIN_DIR='/it'\\''s' sh");
    const windows = commandParts({ ...base, platform: "windows", env: [["INSTL_HOME", "C:\\it's"]] });
    expect(joinParts(windows)).toBe("$env:INSTL_HOME = 'C:\\it''s'; irm https://installer.dev/installer/demo/install.ps1 | iex");
  });

  it("sets variables in the PowerShell session first", () => {
    const parts = commandParts({ ...base, platform: "windows", env: [["INSTL_FORCE", "1"]] });
    expect(joinParts(parts)).toBe("$env:INSTL_FORCE = '1'; irm https://installer.dev/installer/demo/install.ps1 | iex");
  });

  it("tags each option with the setting that produced it", () => {
    const parts = commandParts({ ...base, platform: "macos", version: "v2", env: [["INSTL_FORCE", "1"]] });
    expect(parts.filter((part) => part.kind === "option").map((part) => part.source)).toEqual(["version", "INSTL_FORCE"]);
  });

  it("joins version and match into one query, one part each", () => {
    const parts = commandParts({ ...base, platform: "unix", version: "v2", match: "musl" });
    expect(joinParts(parts)).toBe('curl -fsSL "https://installer.dev/installer/demo/install.sh?version=v2&match=musl" | sh');
    expect(parts.filter((part) => part.kind === "option").map((part) => [part.source, part.text])).toEqual([
      ["version", "?version=v2"],
      ["match", "&match=musl"],
    ]);
  });

  it("leaves the match out of uninstall commands", () => {
    expect(joinParts(commandParts({ ...base, platform: "unix", action: "uninstall", match: "musl" }))).toBe(
      "curl -fsSL https://un.installer.dev/installer/demo/install.sh | sh",
    );
  });

  it("serves uninstall commands from the un subdomain and flashes it", () => {
    const parts = commandParts({ ...base, platform: "linux", action: "uninstall" });
    expect(joinParts(parts)).toBe("curl -fsSL https://un.installer.dev/installer/demo/install.sh | sh");
    expect(parts.find((part) => part.source === "action")?.text).toBe("un.");
  });

  it("builds every command on the short domain too", () => {
    expect(joinParts(commandParts({ ...base, origin: "https://instl.sh", platform: "macos" }))).toBe("curl -fsSL https://instl.sh/installer/demo/install.sh | sh");
    const parts = commandParts({ ...base, origin: "https://instl.sh", platform: "windows", action: "uninstall" });
    expect(joinParts(parts)).toBe("irm https://un.instl.sh/installer/demo/install.ps1 | iex");
    expect(parts.filter((part) => part.source === "domain").map((part) => part.text)).toEqual(["instl.sh/"]);
  });

  it("falls back to the /uninstall path where the origin has no subdomains", () => {
    const parts = commandParts({ ...base, origin: "http://localhost:4321", platform: "windows", action: "uninstall" });
    expect(joinParts(parts)).toBe("irm http://localhost:4321/installer/demo/install.ps1/uninstall | iex");
  });
});

describe("repoCommands", () => {
  it("lists install and uninstall commands for every platform", () => {
    const commands = repoCommands("installer", "demo", { origin: base.origin });
    expect(commands.repository).toBe("installer/demo");
    expect(commands.version).toBeNull();
    expect(commands.install.linux).toEqual({
      command: "curl -fsSL https://installer.dev/installer/demo/install.sh | sh",
      url: "https://installer.dev/installer/demo/install.sh",
    });
    expect(commands.install.windows.command).toBe("irm https://installer.dev/installer/demo/install.ps1 | iex");
    expect(commands.uninstall.macos.url).toBe("https://un.installer.dev/installer/demo/install.sh");    expect(commands.install.macos).toEqual(commands.install.linux);
  });

  it("pins the version on install commands only", () => {
    const commands = repoCommands("installer", "demo", { origin: base.origin, version: "v1.2.3" });
    expect(commands.version).toBe("v1.2.3");
    expect(commands.install.linux.url).toBe("https://installer.dev/installer/demo/install.sh?version=v1.2.3");
    expect(commands.uninstall.linux.url).toBe("https://un.installer.dev/installer/demo/install.sh");
  });
});
