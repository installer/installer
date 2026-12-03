import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fixtures, pwsh, readRelease, run, templates, which } from "../helpers";

interface Host {
  os: string;
  arch: string;
  libc?: string;
  avx2?: boolean;
  unzip?: boolean;
}

interface Case {
  fixture: string;
  repo: string;
  host: Host;
  /** Expected asset, or null when nothing fits the host. */
  asset: string | null;
  sums?: string;
}

const linux: Host = { os: "linux", arch: "x86_64", libc: "gnu" };
const musl: Host = { os: "linux", arch: "x86_64", libc: "musl" };
const macArm: Host = { os: "darwin", arch: "arm64" };
const macIntel: Host = { os: "darwin", arch: "x86_64" };
const win: Host = { os: "windows", arch: "x86_64" };
const winArm: Host = { os: "windows", arch: "arm64" };

const cases: Case[] = [
  { fixture: "installer_instl-demo", repo: "demo", host: linux, asset: "instl-demo_Linux_x86_64.tar.gz", sums: "checksums.txt" },
  { fixture: "installer_instl-demo", repo: "demo", host: macArm, asset: "instl-demo_Darwin_arm64.tar.gz" },
  { fixture: "installer_instl-demo", repo: "demo", host: winArm, asset: "instl-demo_Windows_arm64.zip" },
  { fixture: "installer_instl-demo", repo: "demo", host: { os: "linux", arch: "i386", libc: "gnu" }, asset: "instl-demo_Linux_i386.tar.gz" },
  { fixture: "installer_instl-demo", repo: "demo", host: { os: "linux", arch: "armv7", libc: "gnu" }, asset: null },

  { fixture: "BurntSushi_ripgrep", repo: "ripgrep", host: linux, asset: "ripgrep-16.0.0-x86_64-unknown-linux-gnu.tar.gz", sums: "ripgrep-16.0.0-x86_64-unknown-linux-gnu.tar.gz.sha256" },
  { fixture: "BurntSushi_ripgrep", repo: "ripgrep", host: musl, asset: "ripgrep-16.0.0-x86_64-unknown-linux-musl.tar.gz" },
  { fixture: "BurntSushi_ripgrep", repo: "ripgrep", host: macArm, asset: "ripgrep-16.0.0-aarch64-apple-darwin.tar.gz" },
  { fixture: "BurntSushi_ripgrep", repo: "ripgrep", host: win, asset: "ripgrep-16.0.0-x86_64-pc-windows-msvc.zip" },
  { fixture: "BurntSushi_ripgrep", repo: "ripgrep", host: { os: "linux", arch: "armv7", libc: "gnu" }, asset: "ripgrep-16.0.0-armv7-unknown-linux-gnueabihf.tar.gz" },

  { fixture: "astral-sh_uv", repo: "uv", host: linux, asset: "uv-x86_64-unknown-linux-gnu.tar.gz", sums: "uv-x86_64-unknown-linux-gnu.tar.gz.sha256" },
  { fixture: "astral-sh_uv", repo: "uv", host: { os: "linux", arch: "armv6", libc: "musl" }, asset: "uv-arm-unknown-linux-musleabihf.tar.gz" },
  { fixture: "astral-sh_uv", repo: "uv", host: { os: "linux", arch: "armv7", libc: "gnu" }, asset: "uv-armv7-unknown-linux-gnueabihf.tar.gz" },

  { fixture: "jqlang_jq", repo: "jq", host: linux, asset: "jq-linux64", sums: "sha256sum.txt" },
  { fixture: "jqlang_jq", repo: "jq", host: macArm, asset: "jq-macos-arm64" },
  { fixture: "jqlang_jq", repo: "jq", host: win, asset: "jq-win64.exe" },
  { fixture: "jqlang_jq", repo: "jq", host: { os: "linux", arch: "armv7", libc: "gnu" }, asset: "jq-linux-armhf" },
  { fixture: "jqlang_jq", repo: "jq", host: { os: "linux", arch: "armv6", libc: "gnu" }, asset: "jq-linux-armel" },

  { fixture: "oven-sh_bun", repo: "bun", host: linux, asset: "bun-linux-x64.zip", sums: "SHASUMS256.txt" },
  { fixture: "oven-sh_bun", repo: "bun", host: { ...linux, avx2: false }, asset: "bun-linux-x64-baseline.zip" },
  { fixture: "oven-sh_bun", repo: "bun", host: musl, asset: "bun-linux-x64-musl.zip" },
  { fixture: "oven-sh_bun", repo: "bun", host: macIntel, asset: "bun-darwin-x64.zip" },
  { fixture: "oven-sh_bun", repo: "bun", host: winArm, asset: "bun-windows-aarch64.zip" },
  { fixture: "oven-sh_bun", repo: "bun", host: { ...linux, unzip: false }, asset: null },

  { fixture: "gohugoio_hugo", repo: "hugo", host: linux, asset: "hugo_0.171.0_Linux-64bit.tar.gz", sums: "hugo_0.171.0_checksums.txt" },
  { fixture: "gohugoio_hugo", repo: "hugo", host: win, asset: "hugo_0.171.0_windows-amd64.zip" },
  { fixture: "gohugoio_hugo", repo: "hugo", host: macArm, asset: null },

  { fixture: "mikefarah_yq", repo: "yq", host: { os: "linux", arch: "arm64", libc: "gnu" }, asset: "yq_linux_arm64.tar.gz", sums: "checksums" },
  { fixture: "mikefarah_yq", repo: "yq", host: win, asset: "yq_windows_amd64.zip" },

  { fixture: "cli_cli", repo: "cli", host: macArm, asset: "gh_2.106.0_macOS_arm64.zip" },
  { fixture: "cli_cli", repo: "cli", host: linux, asset: "gh_2.106.0_linux_amd64.tar.gz", sums: "gh_2.106.0_checksums.txt" },
  { fixture: "cli_cli", repo: "cli", host: { os: "linux", arch: "armv7", libc: "gnu" }, asset: "gh_2.106.0_linux_armv6.tar.gz" },

  { fixture: "neovim_neovim", repo: "neovim", host: linux, asset: "nvim-linux-x86_64.tar.gz" },
  { fixture: "neovim_neovim", repo: "neovim", host: win, asset: "nvim-win64.zip" },
  { fixture: "neovim_neovim", repo: "neovim", host: winArm, asset: "nvim-win-arm64.zip" },

  { fixture: "aquasecurity_trivy", repo: "trivy", host: linux, asset: "trivy_0.76.2_Linux-64bit.tar.gz", sums: "trivy_0.76.2_checksums.txt" },
  { fixture: "aquasecurity_trivy", repo: "trivy", host: { os: "linux", arch: "armv7", libc: "gnu" }, asset: "trivy_0.76.2_Linux-ARM.tar.gz" },
  { fixture: "aquasecurity_trivy", repo: "trivy", host: { os: "freebsd", arch: "x86_64" }, asset: "trivy_0.76.2_FreeBSD-64bit.tar.gz" },

  { fixture: "zellij-org_zellij", repo: "zellij", host: linux, asset: "zellij-x86_64-unknown-linux-gnu.tar.gz", sums: "zellij-x86_64-unknown-linux-gnu.sha256sum" },
  { fixture: "zellij-org_zellij", repo: "zellij", host: win, asset: "zellij-x86_64-pc-windows-msvc.zip" },

  { fixture: "denoland_deno", repo: "deno", host: linux, asset: "deno-x86_64-unknown-linux-gnu.zip", sums: "deno-x86_64-unknown-linux-gnu.zip.sha256sum" },
  { fixture: "golangci_golangci-lint", repo: "golangci-lint", host: linux, asset: "golangci-lint-2.15.0-linux-amd64.tar.gz" },
  { fixture: "starship_starship", repo: "starship", host: macArm, asset: "starship-aarch64-apple-darwin.tar.gz" },
  { fixture: "starship_starship", repo: "starship", host: { os: "windows", arch: "i386" }, asset: "starship-i686-pc-windows-msvc.zip" },
  { fixture: "casey_just", repo: "just", host: linux, asset: "just-1.59.0-x86_64-unknown-linux-musl.tar.gz", sums: "SHA256SUMS" },
  { fixture: "charmbracelet_gum", repo: "gum", host: { os: "linux", arch: "armv7", libc: "gnu" }, asset: "gum_2.0.2_Linux_armv7.tar.gz" },
  { fixture: "charmbracelet_gum", repo: "gum", host: macIntel, asset: "gum_2.0.2_Darwin_x86_64.tar.gz" },
  { fixture: "junegunn_fzf", repo: "fzf", host: linux, asset: "fzf-0.75.0-linux_amd64.tar.gz", sums: "fzf_0.75.0_checksums.txt" },
  { fixture: "junegunn_fzf", repo: "fzf", host: winArm, asset: "fzf-0.75.0-windows_arm64.zip" },
];

/** Synthetic releases for rules no recorded fixture exercises. */
const syntheticCases: { names: string[]; repo: string; host: Host; asset: string | null }[] = [
  { names: ["tool_darwin_amd64.tar.gz", "tool_linux_amd64.tar.gz"], repo: "tool", host: macArm, asset: "tool_darwin_amd64.tar.gz" },
  { names: ["tool_darwin_all.tar.gz", "tool_darwin_amd64.tar.gz"], repo: "tool", host: macArm, asset: "tool_darwin_all.tar.gz" },
  { names: ["tool_windows_amd64.zip"], repo: "tool", host: winArm, asset: "tool_windows_amd64.zip" },
  { names: ["mac-tool_linux_amd64.tar.gz", "mac-tool_darwin_arm64.tar.gz"], repo: "mac-tool", host: linux, asset: "mac-tool_linux_amd64.tar.gz" },
  { names: ["tool_linux_amd64.tar.gz", "tool_linux_amd64_debug.tar.gz"], repo: "tool", host: linux, asset: "tool_linux_amd64.tar.gz" },
  { names: ["tool-linux-x64-android.zip"], repo: "tool", host: linux, asset: null },
  { names: ["tool-linux-gnu.tar.gz", "tool-linux-musl.tar.gz"], repo: "tool", host: musl, asset: "tool-linux-musl.tar.gz" },
  { names: ["tool_linux_amd64.deb", "tool_linux_amd64.rpm", "tool-installer.sh"], repo: "tool", host: linux, asset: null },
  { names: ["darwintool_linux_amd64.tar.gz"], repo: "other", host: win, asset: null },
];

/** Picks with INSTL_MATCH set: the terms narrow the files that fit the host. */
const matchCases: { names: string[]; repo: string; host: Host; want: string; asset: string | null }[] = [
  { names: ["tool-x86_64-unknown-linux-gnu.tar.gz", "tool-x86_64-unknown-linux-musl.tar.gz"], repo: "tool", host: linux, want: "musl", asset: "tool-x86_64-unknown-linux-musl.tar.gz" },
  { names: ["hugo_0.150.0_linux-amd64.tar.gz", "hugo_extended_0.150.0_linux-amd64.tar.gz"], repo: "hugo", host: linux, want: "EXTENDED", asset: "hugo_extended_0.150.0_linux-amd64.tar.gz" },
  {
    names: ["tool-full-linux-gnu-amd64.tar.gz", "tool-full-linux-musl-amd64.tar.gz", "tool-linux-musl-amd64.tar.gz"],
    repo: "tool",
    host: linux,
    want: "full,musl",
    asset: "tool-full-linux-musl-amd64.tar.gz",
  },
  { names: ["tool-linux-musl-amd64.tar.gz", "tool-darwin-arm64.tar.gz"], repo: "tool", host: macArm, want: "musl", asset: null },
  { names: ["tool-windows-amd64.zip", "tool-windows-amd64-msvc.zip"], repo: "tool", host: win, want: "msvc", asset: "tool-windows-amd64-msvc.zip" },
  { names: ["tool-windows-amd64.zip"], repo: "tool", host: win, want: "gnu", asset: null },
];

const commandNames: [string, string][] = [
  ["yq_linux_amd64", "yq"],
  ["jq-linux64", "jq"],
  ["installer-demo", "installer-demo"],
  ["tool_v1.2.3_linux_amd64", "tool"],
  ["foo-v2", "foo-v2"],
  ["nvim-linux-x86_64.appimage", "nvim"],
  ["docker-compose-linux-x86_64", "docker-compose"],
  ["rg", "rg"],
  ["golangci-lint", "golangci-lint"],
];

const awks = ["mawk", "gawk", "nawk", "original-awk", "busybox"].filter((awk) => which(awk));

function releaseLines(names: string[]): string {
  return names.map((name) => `asset\t${name}\thttps://github.com/o/r/releases/download/v1/${name}\t\t1`).join("\n") + "\n";
}

function fixtureLines(fixture: string): string {
  const release = readRelease(fixture);
  return releaseLines(release.assets.map((asset) => asset.name));
}

function selectWithAwk(awk: string, input: string, repo: string, host: Host, want = "") {
  const dir = mkdtempSync(join(tmpdir(), "instl-assets-"));
  const file = join(dir, "release.txt");
  writeFileSync(file, input);
  const vars = {
    mode: "select",
    os: host.os,
    arch: host.arch,
    libc: host.libc ?? "",
    avx2: host.avx2 === false ? "0" : "1",
    repo,
    have_unzip: host.unzip === false ? "0" : "1",
    have_xz: "1",
    have_bzip2: "1",
    have_zstd: "0",
    want,
  };
  const args = [
    ...(awk === "busybox" ? ["awk"] : []),
    ...Object.entries(vars).flatMap(([key, value]) => ["-v", `${key}=${value}`]),
    "-f",
    join(templates, "posix/assets.awk"),
    file,
  ];
  const result = run(awk, args, { env: { ...process.env, LC_ALL: "C" } });
  expect(result.stderr).toBe("");
  const lines = result.stdout.split("\n");
  const field = (kind: string) => lines.find((line) => line.startsWith(`${kind}\t`))?.split("\t")[1] ?? null;
  const skipped = lines.filter((line) => line.startsWith("skip\t")).map((line) => line.split("\t")[2]);
  return { asset: field("best"), sums: field("sums"), skipped };
}

describe.each(awks)("assets.awk with %s", (awk) => {
  it.each(cases)("$fixture on $host.os/$host.arch $host.libc picks $asset", ({ fixture, repo, host, asset, sums }) => {
    const choice = selectWithAwk(awk, fixtureLines(fixture), repo, host);
    expect(choice.asset).toBe(asset);
    if (sums) expect(choice.sums).toBe(sums);
  });

  it.each(syntheticCases)("$names on $host.os/$host.arch picks $asset", ({ names, repo, host, asset }) => {
    expect(selectWithAwk(awk, releaseLines(names), repo, host).asset).toBe(asset);
  });

  it.each(matchCases)("$names with match $want picks $asset", ({ names, repo, host, want, asset }) => {
    expect(selectWithAwk(awk, releaseLines(names), repo, host, want).asset).toBe(asset);
  });

  it("lists the files that fit but miss the match", () => {
    const choice = selectWithAwk(awk, releaseLines(["tool-linux-gnu-amd64.tar.gz", "tool-linux-arm64.tar.gz"]), "tool", linux, "musl");
    expect(choice.asset).toBeNull();
    expect(choice.skipped).toEqual(["tool-linux-gnu-amd64.tar.gz"]);
  });

  it("derives command names from file names", () => {
    const dir = mkdtempSync(join(tmpdir(), "instl-names-"));
    const file = join(dir, "names.txt");
    writeFileSync(file, commandNames.map(([path]) => `bin/${path}`).join("\n") + "\n");
    const args = [...(awk === "busybox" ? ["awk"] : []), "-v", "mode=names", "-f", join(templates, "posix/assets.awk"), file];
    const result = run(awk, args, { env: { ...process.env, LC_ALL: "C" } });
    const names = result.stdout.trim().split("\n").map((line) => line.split("\t")[1]);
    expect(names).toEqual(commandNames.map(([, name]) => name));
  });
});

describe.each(awks)("release.awk with %s", (awk) => {
  const raw = readFileSync(join(fixtures, "releases/raw-sharkdp-bat.json"), "utf8");
  const parse = (json: string) => {
    const dir = mkdtempSync(join(tmpdir(), "instl-release-"));
    const file = join(dir, "release.json");
    writeFileSync(file, json);
    const args = [...(awk === "busybox" ? ["awk"] : []), "-f", join(templates, "posix/release.awk"), file];
    return run(awk, args, { env: { ...process.env, LC_ALL: "C" } }).stdout.trim().split("\n");
  };
  const expected = JSON.parse(raw) as { tag_name: string; assets: { name: string; browser_download_url: string; digest: string | null; size: number }[] };
  const expectedLines = [
    `tag\t${expected.tag_name}`,
    ...expected.assets.map((a) => `asset\t${a.name}\t${a.browser_download_url}\t${a.digest ?? ""}\t${a.size}`),
  ];

  it("reads a pretty-printed API response", () => {
    expect(parse(raw)).toEqual(expectedLines);
  });

  it("reads a minified API response", () => {
    expect(parse(JSON.stringify(JSON.parse(raw)))).toEqual(expectedLines);
  });

  it("reports GitHub error messages", () => {
    expect(parse('{"message":"API rate limit exceeded for 1.2.3.4.","documentation_url":"https://docs.github.com"}')).toEqual([
      "message\tAPI rate limit exceeded for 1.2.3.4.",
    ]);
  });
});

describe.skipIf(!pwsh)("PowerShell port of the asset rules", () => {
  const windowsCases: { names: string[]; repo: string; host: Host; asset: string | null; sums?: string }[] = [
    ...cases
      .filter((c) => c.host.os === "windows")
      .map((c) => ({ ...c, names: readRelease(c.fixture).assets.map((a) => a.name) })),
    ...syntheticCases.filter((c) => c.host.os === "windows"),
  ];

  function runPwsh(script: string): string {
    const dir = mkdtempSync(join(tmpdir(), "instl-pwsh-"));
    const path = join(dir, "test.ps1");
    writeFileSync(
      path,
      [
        "Set-StrictMode -Version 3.0",
        "$ErrorActionPreference = 'Stop'",
        "$InstlVerbose = $false",
        "$InstlMatch = ''",
        `. '${join(templates, "powershell/lib.ps1")}'`,
        `. '${join(templates, "powershell/install.ps1")}'`,
        "Initialize-InstlUi",
        script,
      ].join("\n"),
    );
    const result = run(pwsh!, ["-NoProfile", "-NonInteractive", "-File", path], { env: { ...process.env, NO_COLOR: "1" } });
    expect(result.stderr).toBe("");
    return result.stdout.trim();
  }

  it("picks the same assets as assets.awk", () => {
    const calls = windowsCases.map(({ names, repo, host }, i) => {
      const assets = names.map((name) => `[pscustomobject]@{ name = '${name}'; browser_download_url = 'https://github.com/o/r/${name}'; digest = $null; size = 1 }`).join(", ");
      return [
        `$InstlRepo = '${repo}'`,
        `$choice = Select-InstlAsset ([pscustomobject]@{ tag_name = 'v1'; assets = @(${assets}) }) '${host.arch}' $${host.avx2 === false ? "false" : "true"}`,
        `"${i}=" + $(if ($choice) { $choice.Asset.name + '|' + $(if ($choice.Sums) { $choice.Sums.name } else { '' }) } else { '-' })`,
      ].join("\n");
    });
    const output = runPwsh(calls.join("\n"));
    const results = Object.fromEntries(output.split("\n").map((line) => line.split("=") as [string, string]));
    windowsCases.forEach((c, i) => {
      const [asset, sums] = (results[String(i)] ?? "").split("|");
      expect(asset === "-" ? null : asset, JSON.stringify(c)).toBe(c.asset);
      if (c.sums) expect(sums).toBe(c.sums);
    });
  });

  it("applies the same file match", () => {
    const windowsMatches = matchCases.filter((c) => c.host.os === "windows");
    const calls = windowsMatches.map(({ names, repo, host, want }, i) => {
      const assets = names.map((name) => `[pscustomobject]@{ name = '${name}'; browser_download_url = 'https://github.com/o/r/${name}'; digest = $null; size = 1 }`).join(", ");
      return [
        `$InstlRepo = '${repo}'`,
        `$InstlMatch = '${want}'`,
        `$choice = Select-InstlAsset ([pscustomobject]@{ tag_name = 'v1'; assets = @(${assets}) }) '${host.arch}' $true`,
        `"${i}=" + $(if ($choice) { $choice.Asset.name } else { '-' })`,
      ].join("\n");
    });
    const results = Object.fromEntries(runPwsh(calls.join("\n")).split("\n").map((line) => line.split("=") as [string, string]));
    windowsMatches.forEach((c, i) => expect(results[String(i)] === "-" ? null : results[String(i)], JSON.stringify(c)).toBe(c.asset));
  });

  it("derives the same command names", () => {
    const output = runPwsh(commandNames.map(([file]) => `Get-InstlCommandName '${file}.exe'`).join("\n"));
    expect(output.split("\n")).toEqual(commandNames.map(([, name]) => name));
  });
});
