import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { errorScript, generateScript, scriptCommand, type ScriptRequest } from "../../src/lib/instl";
import { pwsh, run, which } from "../helpers";

const base: ScriptRequest = {
  owner: "installer",
  repo: "demo",
  platform: "linux",
  action: "install",
  verbose: false,
  origin: "https://instl.sh",
};

const variants: { name: string; request: ScriptRequest }[] = [
  { name: "linux.sh", request: base },
  { name: "linux-verbose.sh", request: { ...base, verbose: true } },
  { name: "linux-uninstall.sh", request: { ...base, action: "uninstall" } },
  { name: "macos.sh", request: { ...base, platform: "macos" } },
  { name: "macos-pinned.sh", request: { ...base, platform: "macos", version: "v1.0.4" } },
  { name: "windows.ps1", request: { ...base, platform: "windows" } },
  { name: "windows-verbose.ps1", request: { ...base, platform: "windows", verbose: true } },
  { name: "windows-uninstall.ps1", request: { ...base, platform: "windows", action: "uninstall" } },
];

const posixVariants = variants.filter((variant) => variant.name.endsWith(".sh"));
const windowsVariants = variants.filter((variant) => variant.name.endsWith(".ps1"));

function tempFile(name: string, content: string): string {
  const path = join(mkdtempSync(join(tmpdir(), "instl-test-")), name);
  writeFileSync(path, content);
  return path;
}

describe("generateScript", () => {
  it.each(variants)("$name matches its snapshot", async ({ name, request }) => {
    await expect(generateScript(request)).toMatchFileSnapshot(`__snapshots__/${name}`);
  });

  it("bakes request values into single-quoted assignments", () => {
    const script = generateScript({ ...base, owner: "Some-Owner", repo: "my.repo", version: "v2.0.0" });
    expect(script).toContain("INSTL_OWNER='Some-Owner'");
    expect(script).toContain("INSTL_REPO='my.repo'");
    expect(script).toContain("INSTL_SLUG='some-owner/my.repo'");
    expect(script).toContain('INSTL_VERSION="${INSTL_VERSION:-v2.0.0}"');
  });

  it("calls main only on the last line", () => {
    for (const { request } of posixVariants) {
      const lines = generateScript(request).trimEnd().split("\n");
      expect(lines.at(-1)).toBe('main "$@"');
      expect(lines.filter((line) => line === 'main "$@"')).toHaveLength(1);
    }
  });

  it("never calls exit in the PowerShell scripts", () => {
    for (const { request } of windowsVariants) {
      expect(generateScript(request)).not.toMatch(/^\s*exit\b/m);
    }
  });

  it("shows the matching command in the header", () => {
    expect(scriptCommand(base)).toBe("curl -fsSL https://instl.sh/installer/demo/linux | sh");
    expect(scriptCommand({ ...base, platform: "windows", version: "v1.0.0" })).toBe(
      "irm https://instl.sh/installer/demo/windows?version=v1.0.0 | iex",
    );
  });
});

describe("POSIX scripts", () => {
  const shells = ["sh", "dash", "bash", "zsh", "busybox"].filter((shell) => which(shell));

  it.each(posixVariants)("$name parses in every available shell", ({ request }) => {
    const path = tempFile("script.sh", generateScript(request));
    for (const shell of shells) {
      const args = shell === "busybox" ? ["sh", "-n", path] : ["-n", path];
      const result = run(shell, args);
      expect(result.stderr, `${shell} -n`).toBe("");
      expect(result.status, `${shell} -n`).toBe(0);
    }
  });

  it.skipIf(!which("shellcheck")).each(posixVariants)("$name passes shellcheck", ({ request }) => {
    const path = tempFile("script.sh", generateScript(request));
    const result = run("shellcheck", ["--shell=sh", "--severity=style", path]);
    expect(result.stdout).toBe("");
    expect(result.status).toBe(0);
  });
});

describe.skipIf(!pwsh)("PowerShell scripts", () => {
  it.each(windowsVariants)("$name parses without errors", ({ request }) => {
    const path = tempFile("script.ps1", generateScript(request));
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
    expect(result.stderr).toBe(`instl.sh: ${hostile}\n`);
    expect(run("ls", [dir]).stdout).toBe("");
  });

  it("replaces control characters", () => {
    expect(errorScript("a\nb\u001b[31m")).toContain("'instl.sh: a?b?[31m'");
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
