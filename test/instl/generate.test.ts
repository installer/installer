import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { errorScript, generateMachineScript, generateScript, scriptCommand, type MachineScriptRequest, type ScriptRequest } from "../../src/lib/instl";
import { pwsh, run, which } from "../helpers";

const base: ScriptRequest = {
  owner: "installer",
  repo: "demo",
  platform: "unix",
  action: "install",
  verbose: false,
  origin: "https://installer.dev",
};

const machine = (request: Pick<MachineScriptRequest, "action" | "platform">): MachineScriptRequest => ({ ...request, origin: "https://installer.dev" });

const variants: { name: string; script: string }[] = [
  { name: "install.sh", script: generateScript(base) },
  { name: "install-verbose.sh", script: generateScript({ ...base, verbose: true }) },
  { name: "install-pinned.sh", script: generateScript({ ...base, version: "v1.0.4" }) },
  { name: "install-match.sh", script: generateScript({ ...base, match: "musl" }) },
  { name: "install-match.ps1", script: generateScript({ ...base, platform: "windows", match: "musl" }) },
  { name: "uninstall.sh", script: generateScript({ ...base, action: "uninstall" }) },
  { name: "update.sh", script: generateMachineScript(machine({ action: "update", platform: "unix" })) },
  { name: "remove.sh", script: generateMachineScript(machine({ action: "remove", platform: "unix" })) },
  { name: "install.ps1", script: generateScript({ ...base, platform: "windows" }) },
  { name: "install-verbose.ps1", script: generateScript({ ...base, platform: "windows", verbose: true }) },
  { name: "uninstall.ps1", script: generateScript({ ...base, platform: "windows", action: "uninstall" }) },
  { name: "update.ps1", script: generateMachineScript(machine({ action: "update", platform: "windows" })) },
  { name: "remove.ps1", script: generateMachineScript(machine({ action: "remove", platform: "windows" })) },
];

const posixVariants = variants.filter((variant) => variant.name.endsWith(".sh"));
const windowsVariants = variants.filter((variant) => variant.name.endsWith(".ps1"));

function tempFile(name: string, content: string): string {
  const path = join(mkdtempSync(join(tmpdir(), "instl-test-")), name);
  writeFileSync(path, content);
  return path;
}

describe("generateScript", () => {
  it.each(variants)("$name matches its snapshot", async ({ name, script }) => {
    await expect(script).toMatchFileSnapshot(`__snapshots__/${name}`);
  });

  it("bakes request values into single-quoted assignments", () => {
    const script = generateScript({ ...base, owner: "Some-Owner", repo: "my.repo", version: "v2.0.0" });
    expect(script).toContain("INSTL_OWNER='Some-Owner'");
    expect(script).toContain("INSTL_REPO='my.repo'");
    expect(script).toContain("INSTL_SLUG='some-owner/my.repo'");
    expect(script).toContain('INSTL_VERSION="${INSTL_VERSION:-v2.0.0}"');
  });

  it("calls main only on the last line", () => {
    for (const { script } of posixVariants) {
      const lines = script.trimEnd().split("\n");
      expect(lines.at(-1)).toBe('main "$@"');
      expect(lines.filter((line) => line === 'main "$@"')).toHaveLength(1);
    }
  });

  it("never calls exit in the PowerShell scripts", () => {
    for (const { script } of windowsVariants) {
      expect(script).not.toMatch(/^\s*exit\b/m);
    }
  });

  it("shows the matching command in the header", () => {
    expect(scriptCommand(base)).toBe("curl -fsSL https://installer.dev/installer/demo/install.sh | sh");
    expect(scriptCommand({ ...base, platform: "windows", version: "v1.0.0" })).toBe(
      'irm "https://installer.dev/installer/demo/install.ps1?version=v1.0.0" | iex',
    );
    expect(scriptCommand({ ...base, version: "v1.0.0", match: "musl" })).toBe(
      'curl -fsSL "https://installer.dev/installer/demo/install.sh?version=v1.0.0&match=musl" | sh',
    );
  });

  it("serves the older /linux and /macos routes the install.sh script", () => {
    for (const platform of ["linux", "macos"] as const) {
      expect(generateScript({ ...base, platform })).toBe(generateScript(base));
      expect(generateMachineScript(machine({ action: "update", platform }))).toBe(generateMachineScript(machine({ action: "update", platform: "unix" })));
    }
  });
});

describe("POSIX scripts", () => {
  const shells = ["sh", "dash", "bash", "zsh", "busybox"].filter((shell) => which(shell));

  it.each(posixVariants)("$name parses in every available shell", ({ script }) => {
    const path = tempFile("script.sh", script);
    for (const shell of shells) {
      const args = shell === "busybox" ? ["sh", "-n", path] : ["-n", path];
      const result = run(shell, args);
      expect(result.stderr, `${shell} -n`).toBe("");
      expect(result.status, `${shell} -n`).toBe(0);
    }
  });

  it.skipIf(!which("shellcheck")).each(posixVariants)("$name passes shellcheck", ({ script }) => {
    const path = tempFile("script.sh", script);
    const result = run("shellcheck", ["--shell=sh", "--severity=style", path]);
    expect(result.stdout).toBe("");
    expect(result.status).toBe(0);
  });
});

describe.skipIf(!pwsh)("PowerShell scripts", () => {
  it.each(windowsVariants)("$name parses without errors", ({ script }) => {
    const path = tempFile("script.ps1", script);
    const result = run(pwsh!, [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `$errors = $null; [void][System.Management.Automation.Language.Parser]::ParseFile('${path}', [ref]$null, [ref]$errors); $errors | ForEach-Object { $_.Message }`,
    ]);
    expect(result.stdout.trim()).toBe("");
    expect(result.status).toBe(0);
  });
});

describe("errorScript", () => {
  const hostile = `unknown platform "$(touch pwned)'; rm -rf ~; echo '"`;

  it("prints the message and fails in sh without running anything", () => {
    const dir = mkdtempSync(join(tmpdir(), "instl-test-"));
    const result = run("sh", [], { input: errorScript(hostile), cwd: dir });
    expect(result.status).toBe(1);
    expect(result.stderr).toBe(`installer.dev: ${hostile}\n`);
    expect(run("ls", [dir]).stdout).toBe("");
  });

  it("replaces control characters", () => {
    expect(errorScript("a\nb\u001b[31m")).toContain("'installer.dev: a?b?[31m'");
  });

  it.skipIf(!pwsh)("does not parse in PowerShell, so nothing runs there", () => {
    const path = tempFile("error.ps1", errorScript(hostile));
    const result = run(pwsh!, [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `$errors = $null; [void][System.Management.Automation.Language.Parser]::ParseFile('${path}', [ref]$null, [ref]$errors); $errors.Count`,
    ]);
    expect(Number(result.stdout.trim())).toBeGreaterThan(0);
  });
});
