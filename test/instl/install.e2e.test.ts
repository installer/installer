import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { generateMachineScript, generateScript, type ScriptRequest } from "../../src/lib/instl";
import { run } from "../helpers";

// The generated script runs for real against a fake GitHub: a `curl` stub
// first on PATH answers from files under $FAKE_GITHUB.
const fakeCurl = `#!/bin/sh
out=""; format=""; url=""
while [ $# -gt 0 ]; do
	case "$1" in
		--output) out=$2; shift ;;
		--write-out) format=$2; shift ;;
		--config) cat >/dev/null; shift ;;
		--proto | --retry | --retry-delay | --connect-timeout | --speed-limit | --speed-time | --user-agent) shift ;;
		-*) ;;
		*) url=$1 ;;
	esac
	shift
done
printf '%s\\n' "$url" >>"$FAKE_GITHUB/requests.log"
case "$url" in
	https://api.github.com/*) file="$FAKE_GITHUB/api/\${url#https://api.github.com/}.json" ;;
	https://github.com/*) file="$FAKE_GITHUB/files/\${url#https://github.com/}" ;;
esac
if [ -f "$file" ]; then
	if [ "$out" = - ]; then cat "$file"; else cp "$file" "$out"; fi
	status=200
else
	[ "$out" = - ] || printf '{"message":"Not Found"}' >"$out"
	status=404
fi
if [ -n "$format" ]; then
	printf '%s' "$status"
	exit 0
fi
[ "$status" = 200 ] || exit 22
`;

const request: ScriptRequest = {
  owner: "acme",
  repo: "tool",
  platform: "unix",
  action: "install",
  verbose: false,
  origin: "https://installer.dev",
};

/** A file that passes the installer's ELF magic check. */
function fakeBinary(label: string): Buffer {
  return Buffer.concat([Buffer.from([0x7f, 0x45, 0x4c, 0x46]), Buffer.from(`\n${label}\n`)]);
}

function sha256(file: string): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

let work: string;
let home: string;
let fake: string;

function write(path: string, content: string | Buffer) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

interface AssetSpec {
  name: string;
  /** Files inside a tar.gz; a bare binary when omitted. */
  files?: Record<string, Buffer | string>;
  binary?: Buffer;
  digest?: "valid" | "wrong" | "none";
}

/** Publishes a release of acme/tool and optionally makes it the latest. */
function publish(tag: string, assets: AssetSpec[], { latest = true } = {}) {
  const listed = assets.map((asset) => {
    const path = join(fake, "files/acme/tool/releases/download", tag, asset.name);
    mkdirSync(dirname(path), { recursive: true });
    if (asset.files) {
      const staging = mkdtempSync(join(work, "stage-"));
      for (const [file, content] of Object.entries(asset.files)) {
        write(join(staging, file), content);
        if (Buffer.isBuffer(content)) chmodSync(join(staging, file), 0o755);
      }
      const result = run("tar", ["-czf", path, "-C", staging, "."]);
      expect(result.status).toBe(0);
    } else {
      writeFileSync(path, asset.binary ?? fakeBinary(tag));
    }
    const digest =
      asset.digest === "none" ? null : asset.digest === "wrong" ? `sha256:${"0".repeat(64)}` : `sha256:${sha256(path)}`;
    return {
      name: asset.name,
      size: readFileSync(path).length,
      digest,
      browser_download_url: `https://github.com/acme/tool/releases/download/${tag}/${asset.name}`,
    };
  });
  const release = JSON.stringify({ tag_name: tag, assets: listed }, null, 2);
  write(join(fake, `api/repos/acme/tool/releases/tags/${tag}.json`), release);
  if (latest) write(join(fake, "api/repos/acme/tool/releases/latest.json"), release);
}

function install(env: Record<string, string> = {}, scriptRequest: Partial<ScriptRequest> = {}) {
  return runScript(generateScript({ ...request, ...scriptRequest }), env);
}

function update(env: Record<string, string> = {}) {
  return runScript(generateMachineScript({ action: "update", platform: "unix", origin: "https://installer.dev" }), env);
}

function remove(env: Record<string, string> = {}) {
  return runScript(generateMachineScript({ action: "remove", platform: "unix", origin: "https://installer.dev" }), env);
}

function runScript(script: string, env: Record<string, string>) {
  writeFileSync(join(fake, "requests.log"), "");
  const result = run("sh", [], {
    input: script,
    env: {
      PATH: `${join(work, "fakebin")}:/usr/bin:/bin`,
      HOME: home,
      SHELL: "/bin/bash",
      LANG: "C.UTF-8",
      TERM: "dumb",
      FAKE_GITHUB: fake,
      ...env,
    },
  });
  return { ...result, requests: readFileSync(join(fake, "requests.log"), "utf8").trim().split("\n") };
}

const appDir = () => join(home, ".local/share/instl/acme/tool");
const link = (name = "tool") => join(home, ".local/bin", name);

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), "instl-e2e-"));
  home = join(work, "home");
  fake = join(work, "github");
  mkdirSync(home);
  write(join(work, "fakebin/curl"), fakeCurl);
  chmodSync(join(work, "fakebin/curl"), 0o755);
  write(join(fake, "api/repos/acme/tool.json"), '{"full_name":"acme/tool"}');
  return () => rmSync(work, { recursive: true, force: true });
});

const archive = (tag: string): AssetSpec => ({
  name: `tool_${tag.slice(1)}_linux_amd64.tar.gz`,
  files: { [`tool-${tag}/tool`]: fakeBinary(tag), [`tool-${tag}/README.md`]: "readme" },
});

/** The gnu and musl builds of a release; the binaries tell them apart. */
const libcBuilds = (tag: string): AssetSpec[] =>
  ["gnu", "musl"].map((libc) => ({ name: `tool-${tag}-x86_64-unknown-linux-${libc}.tar.gz`, files: { tool: fakeBinary(`${tag} ${libc}`) } }));

describe.skipIf(process.platform !== "linux" || process.arch !== "x64")("generated install script", () => {
  it("installs, links the command and records a receipt", () => {
    publish("v1.0.0", [archive("v1.0.0"), { name: "tool_1.0.0_darwin_arm64.tar.gz", files: { tool: fakeBinary("mac") } }]);
    const result = install();

    expect(result.stderr).toContain("Verified    sha256 · GitHub digest");
    expect(result.status).toBe(0);
    expect(readlinkSync(link())).toBe(join(appDir(), "tool"));
    expect(readFileSync(link(), "utf8")).toContain("v1.0.0");
    expect(existsSync(join(appDir(), "README.md"))).toBe(true);
    const receipt = readFileSync(join(appDir(), ".instl-receipt"), "utf8");
    expect(receipt).toContain("version=v1.0.0\n");
    expect(receipt).toContain("asset=tool_1.0.0_linux_amd64.tar.gz\n");
    expect(receipt).toContain("command=tool\n");
    // Without a terminal the current shell (bash) gets the PATH line.
    expect(readFileSync(join(home, ".bashrc"), "utf8")).toBe('\n# added by installer.dev\nexport PATH="$HOME/.local/bin:$PATH"\n');
    expect(readFileSync(join(home, ".profile"), "utf8")).toContain("# added by installer.dev");
  });

  it("does nothing when the same release is installed, then upgrades in place", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    expect(install().status).toBe(0);

    const again = install();
    expect(again.status).toBe(0);
    expect(again.stderr).toContain("v1.0.0 is already installed");
    expect(again.requests.some((url) => url.includes("/download/"))).toBe(false);
    // The PATH line is written once.
    expect(readFileSync(join(home, ".bashrc"), "utf8").match(/added by installer\.dev/g)).toHaveLength(1);

    publish("v2.0.0", [archive("v2.0.0")]);
    const upgrade = install();
    expect(upgrade.status).toBe(0);
    expect(upgrade.stderr).toContain("Upgraded    v1.0.0 → v2.0.0");
    expect(readFileSync(link(), "utf8")).toContain("v2.0.0");
  });

  it("installs a pinned release", () => {
    publish("v1.0.0", [archive("v1.0.0")], { latest: false });
    publish("v2.0.0", [archive("v2.0.0")]);
    const result = install({}, { version: "v1.0.0" });
    expect(result.status).toBe(0);
    expect(result.requests[0]).toBe("https://api.github.com/repos/acme/tool/releases/tags/v1.0.0");
    expect(readFileSync(link(), "utf8")).toContain("v1.0.0");
  });

  it("aborts on a checksum mismatch and keeps the previous install", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    expect(install().status).toBe(0);
    publish("v2.0.0", [{ ...archive("v2.0.0"), digest: "wrong" }]);

    const result = install();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Checksum mismatch for tool_2.0.0_linux_amd64.tar.gz");
    expect(result.stderr).toContain("Nothing was changed");
    expect(readFileSync(link(), "utf8")).toContain("v1.0.0");
  });

  it("verifies against a checksum file when GitHub has no digest", () => {
    publish("v1.0.0", [{ ...archive("v1.0.0"), digest: "none" }]);
    const tarball = join(fake, "files/acme/tool/releases/download/v1.0.0/tool_1.0.0_linux_amd64.tar.gz");
    write(join(fake, "files/acme/tool/releases/download/v1.0.0/checksums.txt"), `${sha256(tarball)}  tool_1.0.0_linux_amd64.tar.gz\n`);
    const release = JSON.parse(readFileSync(join(fake, "api/repos/acme/tool/releases/latest.json"), "utf8")) as { assets: unknown[] };
    release.assets.push({ name: "checksums.txt", size: 1, digest: null, browser_download_url: "https://github.com/acme/tool/releases/download/v1.0.0/checksums.txt" });
    write(join(fake, "api/repos/acme/tool/releases/latest.json"), JSON.stringify(release));

    const result = install();
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("Verified    sha256 · checksums.txt");
  });

  it("warns about unverifiable downloads unless a checksum is required", () => {
    publish("v1.0.0", [{ ...archive("v1.0.0"), digest: "none" }]);
    const required = install({ INSTL_REQUIRE_CHECKSUM: "1" });
    expect(required.status).toBe(1);
    expect(required.stderr).toContain("Could not verify");
    expect(existsSync(link())).toBe(false);

    const result = install();
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("Not verified: the release publishes no checksum");
  });

  it("refuses to replace a command it does not own", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    write(link(), "#!/bin/sh\necho mine\n");

    const result = install();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("~/.local/bin/tool already exists");
    expect(existsSync(appDir())).toBe(false);
    expect(readFileSync(link(), "utf8")).toContain("mine");

    const forced = install({ INSTL_FORCE: "1" });
    expect(forced.status).toBe(0);
    expect(lstatSync(link()).isSymbolicLink()).toBe(true);
  });

  it("names a bare binary after its command", () => {
    publish("v1.0.0", [{ name: "tool-linux-amd64", binary: fakeBinary("bare") }]);
    const result = install();
    expect(result.status).toBe(0);
    expect(readlinkSync(link())).toBe(join(appDir(), "tool"));
  });

  it("leaves shell files alone when asked and explains the PATH line", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    const result = install({ INSTL_MODIFY_PATH: "no" });
    expect(result.status).toBe(0);
    expect(existsSync(join(home, ".bashrc"))).toBe(false);
    expect(result.stderr).toContain('export PATH="$HOME/.local/bin:$PATH"');
  });

  it("adds the bin directory to $GITHUB_PATH in GitHub Actions", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    const githubPath = join(work, "github_path");
    writeFileSync(githubPath, "");
    const result = install({ GITHUB_PATH: githubPath, CI: "true" });
    expect(result.status).toBe(0);
    expect(readFileSync(githubPath, "utf8")).toBe(`${join(home, ".local/bin")}\n`);
  });

  it("explains a missing release and a missing repository", () => {
    const noRelease = install();
    expect(noRelease.status).toBe(1);
    expect(noRelease.stderr).toContain("acme/tool has no published release");

    rmSync(join(fake, "api/repos/acme/tool.json"));
    const noRepo = install();
    expect(noRepo.status).toBe(1);
    expect(noRepo.stderr).toContain("Repository acme/tool not found");
  });

  it("explains a release without a matching file", () => {
    publish("v1.0.0", [{ name: "tool_1.0.0_windows_amd64.zip", files: { "tool.exe": "x" } }]);
    const result = install();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("No file in release v1.0.0 fits linux/x86_64");
    expect(result.stderr).toContain("tool_1.0.0_windows_amd64.zip");
  });

  it("uninstalls what it installed", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    expect(install().status).toBe(0);
    const result = install({}, { action: "uninstall" });
    expect(result.status).toBe(0);
    expect(existsSync(link())).toBe(false);
    expect(existsSync(appDir())).toBe(false);
    expect(result.stderr).toContain("Removed     ~/.local/share/instl/acme/tool · v1.0.0");
  });

  it("stops on a download that is shorter than the release says", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    const latest = join(fake, "api/repos/acme/tool/releases/latest.json");
    const release = JSON.parse(readFileSync(latest, "utf8")) as { assets: { size: number }[] };
    release.assets[0]!.size += 1;
    write(latest, JSON.stringify(release));

    const result = install();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("The download of tool_1.0.0_linux_amd64.tar.gz is incomplete");
    expect(result.stderr).toContain("Nothing was changed");
    expect(existsSync(appDir())).toBe(false);
  });

  it("reports an archive that does not unpack and leaves nothing behind", () => {
    publish("v1.0.0", [{ name: "tool_1.0.0_linux_amd64.tar.gz", binary: Buffer.from("not a tar archive") }]);

    const result = install();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Could not unpack tool_1.0.0_linux_amd64.tar.gz");
    expect(result.stderr).toContain("Nothing was changed");
    // The stream failed first, then the download to a file told why.
    expect(result.requests.filter((url) => url.includes("/download/"))).toHaveLength(2);
    expect(existsSync(join(home, ".local/share/instl"))).toBe(false);
  });

  it("reads a release that GitHub sends gzipped", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    expect(run("gzip", [join(fake, "api/repos/acme/tool/releases/latest.json")]).status).toBe(0);
    run("mv", [join(fake, "api/repos/acme/tool/releases/latest.json.gz"), join(fake, "api/repos/acme/tool/releases/latest.json")]);

    const result = install();
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("Release     v1.0.0");
  });

  it("links scripts, but no setup script, when the release has no binary", () => {
    const script = (name: string) => Buffer.from(`#!/bin/sh\necho ${name}\n`);
    publish("v1.0.0", [{ name: "tool_1.0.0_linux_amd64.tar.gz", files: { "installer-tool": script("tool"), "install.sh": script("setup"), setup: script("setup") } }]);
    expect(install().status).toBe(0);
    expect(readdirSync(join(home, ".local/bin"))).toEqual(["installer-tool"]);
  });

  it("links the binaries marked executable, or every binary when none is marked", () => {
    const unmarked = fakeBinary("helper").toString("latin1");
    publish("v1.0.0", [{ name: "tool_1.0.0_linux_amd64.tar.gz", files: { tool: fakeBinary("v1.0.0"), helper: unmarked } }]);
    expect(install().status).toBe(0);
    expect(readdirSync(join(home, ".local/bin"))).toEqual(["tool"]);

    publish("v2.0.0", [{ name: "tool_2.0.0_linux_amd64.tar.gz", files: { tool: unmarked, helper: unmarked } }]);
    expect(install().status).toBe(0);
    expect(readdirSync(join(home, ".local/bin")).sort()).toEqual(["helper", "tool"]);
  });

  it("removes the link of a command the new release no longer has", () => {
    publish("v1.0.0", [{ name: "tool_1.0.0_linux_amd64.tar.gz", files: { "old-tool": fakeBinary("v1.0.0") } }]);
    expect(install().status).toBe(0);
    expect(readdirSync(join(home, ".local/bin"))).toEqual(["old-tool"]);

    publish("v2.0.0", [archive("v2.0.0")]);
    const upgrade = install();
    expect(upgrade.status).toBe(0);
    expect(upgrade.stderr).toContain("Removed     ~/.local/bin/old-tool · not in v2.0.0");
    expect(readdirSync(join(home, ".local/bin"))).toEqual(["tool"]);
  });

  it("leaves a directory without a receipt alone", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    const mine = join(appDir(), "notes.txt");
    write(mine, "mine");

    const result = install();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("~/.local/share/instl/acme/tool already exists");
    expect(result.requests.some((url) => url.includes("/download/"))).toBe(false);

    const uninstalled = install({}, { action: "uninstall" });
    expect(uninstalled.status).toBe(1);
    expect(uninstalled.stderr).toContain("is not an installer.dev install");
    expect(readFileSync(mine, "utf8")).toBe("mine");

    expect(install({ INSTL_FORCE: "1" }).status).toBe(0);
    expect(existsSync(mine)).toBe(false);
    expect(readlinkSync(link())).toBe(join(appDir(), "tool"));
  });

  it("leaves no staging directory behind", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    expect(install().status).toBe(0);
    publish("v2.0.0", [archive("v2.0.0")]);
    expect(install().status).toBe(0);
    expect(readdirSync(join(home, ".local/share/instl"))).toEqual(["acme"]);
    expect(readdirSync(join(home, ".local/share/instl/acme"))).toEqual(["tool"]);
  });

  it("shows the home directory as ~ in verbose output", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    const result = install({ INSTL_VERBOSE: "1" });

    expect(result.status).toBe(0);
    expect(result.stderr).toContain("paths: home=~/.local/share/instl bin=~/.local/bin app=~/.local/share/instl/acme/tool");
    expect(result.stderr).toContain("into ~/.local/share/instl/.staging/");
    expect(result.stderr).not.toContain(home);
  });

  it("keeps a sibling of the home directory whole in verbose output", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    const result = install({ INSTL_VERBOSE: "1", INSTL_HOME: `${home}2/instl` });

    expect(result.status).toBe(0);
    expect(result.stderr).toContain(`paths: home=${home}2/instl bin=~/.local/bin`);
  });

  it("reinstalls when the installed command is gone", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    expect(install().status).toBe(0);
    rmSync(join(appDir(), "tool"));

    const result = install();
    expect(result.status).toBe(0);
    expect(result.stderr).not.toContain("already installed");
    expect(readFileSync(link(), "utf8")).toContain("v1.0.0");
  });

  it("links only files whose names can be commands", () => {
    publish("v1.0.0", [
      { name: "tool_1.0.0_linux_amd64.tar.gz", files: { tool: fakeBinary("tool"), "bad name": fakeBinary("bad"), "-rf": fakeBinary("dash") } },
    ]);
    const result = install();
    expect(result.status).toBe(0);
    expect(readdirSync(join(home, ".local/bin"))).toEqual(["tool"]);
    expect(readFileSync(join(appDir(), ".instl-receipt"), "utf8").match(/^command=/gm)).toHaveLength(1);
  });

  it("writes no PATH line for a bin directory that is not safe inside quotes", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    const binDir = join(home, 'bin"; touch pwned; "');
    const result = install({ INSTL_BIN_DIR: binDir });
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("PATH unchanged");
    expect(existsSync(join(home, ".bashrc"))).toBe(false);
    expect(lstatSync(join(binDir, "tool")).isSymbolicLink()).toBe(true);
  });

  it("treats a bin directory with a trailing slash as the same directory", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    expect(install().status).toBe(0);
    publish("v2.0.0", [archive("v2.0.0")]);
    const result = install({ INSTL_BIN_DIR: `${join(home, ".local/bin")}/`, INSTL_HOME: `${join(home, ".local/share/instl")}//` });
    expect(result.status).toBe(0);
    expect(readlinkSync(link())).toBe(join(appDir(), "tool"));
  });

  it("expands a leading tilde in INSTL_HOME and INSTL_BIN_DIR", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    const result = install({ INSTL_HOME: "~/apps", INSTL_BIN_DIR: "~/cmd" });
    expect(result.status).toBe(0);
    expect(readlinkSync(join(home, "cmd/tool"))).toBe(join(home, "apps/acme/tool/tool"));
  });

  it("rejects a token that would break out of the request header", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    const result = install({ GITHUB_TOKEN: 'ghp_x"\nurl = "https://example.com' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("holds characters that no GitHub token has");
    expect(result.requests).toEqual([""]);
  });

  it("records a pinned install in the receipt until the next unpinned run", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    expect(install({}, { version: "v1.0.0" }).status).toBe(0);
    expect(readFileSync(join(appDir(), ".instl-receipt"), "utf8")).toContain("pinned=true\n");
    expect(install({ INSTL_FORCE: "1" }).status).toBe(0);
    expect(readFileSync(join(appDir(), ".instl-receipt"), "utf8")).not.toContain("pinned=");
  });

  it("installs the build that a file match names and records the match", () => {
    publish("v1.0.0", libcBuilds("v1.0.0"));
    expect(install({}, { match: "musl" }).status).toBe(0);
    expect(readFileSync(link(), "utf8")).toContain("v1.0.0 musl");
    expect(readFileSync(join(appDir(), ".instl-receipt"), "utf8")).toContain("match=musl\n");

    // Dropping the match is a change, even though the release is the same.
    expect(install().status).toBe(0);
    expect(readFileSync(link(), "utf8")).toContain("v1.0.0 gnu");
    expect(readFileSync(join(appDir(), ".instl-receipt"), "utf8")).not.toContain("match=");
  });

  it("lets INSTL_MATCH override the match of the URL", () => {
    publish("v1.0.0", libcBuilds("v1.0.0"));
    expect(install({ INSTL_MATCH: "GNU" }, { match: "musl" }).status).toBe(0);
    expect(readFileSync(link(), "utf8")).toContain("v1.0.0 gnu");
  });

  it("stops when no file that fits contains the match", () => {
    publish("v1.0.0", libcBuilds("v1.0.0"));
    const result = install({ INSTL_MATCH: "static" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('No file in release v1.0.0 for linux/x86_64 matches "static"');
    expect(result.stderr).toContain("tool-v1.0.0-x86_64-unknown-linux-gnu.tar.gz");
    expect(existsSync(appDir())).toBe(false);
  });

  it("rejects a match that awk would read as an escape", () => {
    publish("v1.0.0", libcBuilds("v1.0.0"));
    const result = install({ INSTL_MATCH: "mu\\sl" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("INSTL_MATCH is not a valid file match");
  });
});

describe.skipIf(process.platform !== "linux" || process.arch !== "x64")("generated update script", () => {
  it("says so when nothing is installed", () => {
    const result = update();
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("Nothing to update");
  });

  it("upgrades every install, then reports them up to date", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    expect(install().status).toBe(0);
    publish("v2.0.0", [archive("v2.0.0")]);

    const result = update();
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("Found       1 install in ~/.local/share/instl");
    expect(result.stderr).toContain("acme/tool  v1.0.0 → v2.0.0");
    expect(result.stderr).toContain("Done. 1 updated");
    expect(readFileSync(link(), "utf8")).toContain("v2.0.0");

    const again = update();
    expect(again.status).toBe(0);
    expect(again.stderr).toContain("acme/tool  v2.0.0 · up to date");
    expect(again.requests.some((url) => url.includes("/download/"))).toBe(false);
  });

  it("keeps pinned installs at their version", () => {
    publish("v1.0.0", [archive("v1.0.0")], { latest: false });
    publish("v2.0.0", [archive("v2.0.0")]);
    expect(install({}, { version: "v1.0.0" }).status).toBe(0);

    const result = update({ INSTL_VERSION: "v2.0.0" });
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("acme/tool  v1.0.0 · pinned");
    expect(result.stderr).toContain("Done. 1 pinned");
    expect(readFileSync(link(), "utf8")).toContain("v1.0.0");
  });

  it("keeps the file match of every install", () => {
    publish("v1.0.0", libcBuilds("v1.0.0"));
    expect(install({}, { match: "musl" }).status).toBe(0);
    publish("v2.0.0", libcBuilds("v2.0.0"));

    const result = update({ INSTL_MATCH: "gnu" });
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("acme/tool  v1.0.0 → v2.0.0");
    expect(readFileSync(link(), "utf8")).toContain("v2.0.0 musl");
    expect(readFileSync(join(appDir(), ".instl-receipt"), "utf8")).toContain("match=musl\n");
  });

  it("goes on after a failed install and exits non-zero", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    expect(install().status).toBe(0);
    write(join(home, ".local/share/instl/ghost/gone/.instl-receipt"), "source=https://instl.sh/Ghost/Gone\nversion=v1.0.0\n");

    const result = update();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Ghost/Gone  Repository Ghost/Gone not found");
    expect(result.stderr).toContain("acme/tool   v1.0.0 · up to date");
    expect(result.stderr).toContain("1 up to date, 1 failed");
  });
  it("fails an install whose name cannot be a repository", () => {
    write(join(home, ".local/share/instl/ghost/go ne/.instl-receipt"), "version=v1.0.0\n");
    const result = update();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Not a GitHub repository: ghost/go ne");
    expect(result.requests).toEqual([""]);
  });

  it("finds installs of repositories that start with a dot", () => {
    write(join(home, ".local/share/instl/acme/.github/.instl-receipt"), "source=https://installer.dev/acme/.github\nversion=v1.0.0\npinned=true\n");
    const result = update();
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("acme/.github  v1.0.0 · pinned");
  });
});

describe.skipIf(process.platform !== "linux" || process.arch !== "x64")("generated remove script", () => {
  it("says so when nothing is installed", () => {
    const result = remove({ CI: "true" });
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("Nothing to remove");
  });

  it("removes nothing without a confirmation", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    expect(install().status).toBe(0);
    const result = remove({ CI: "true" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Nothing removed without a confirmation");
    expect(existsSync(link())).toBe(true);
    expect(existsSync(appDir())).toBe(true);
  });

  it("removes every install, its links and the marked PATH lines", () => {
    write(join(home, ".bashrc"), "alias ll='ls -l'\n");
    publish("v1.0.0", [archive("v1.0.0")]);
    expect(install().status).toBe(0);
    const fish = join(home, ".config/fish/conf.d/instl.fish");
    write(fish, '\n# added by instl.sh\ncontains -- "/x" $PATH; or set -gx PATH "/x" $PATH\n');
    const foreign = join(home, ".local/bin/other");
    run("ln", ["-s", "/usr/bin/env", foreign]);

    const result = remove({ INSTL_YES: "1", CI: "true" });
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("Installs    1 install in ~/.local/share/instl");
    expect(result.stderr).toContain("acme/tool · v1.0.0");
    expect(result.stderr).toContain("Removed     ~/.local/share/instl");
    expect(existsSync(link())).toBe(false);
    expect(existsSync(join(home, ".local/share/instl"))).toBe(false);
    expect(lstatSync(foreign).isSymbolicLink()).toBe(true);
    expect(readFileSync(join(home, ".bashrc"), "utf8")).toBe("alias ll='ls -l'\n");
    expect(readFileSync(join(home, ".profile"), "utf8")).toBe("");
    expect(existsSync(fish)).toBe(false);
  });

  it("keeps what it did not install in a shared INSTL_HOME", () => {
    publish("v1.0.0", [archive("v1.0.0")]);
    const shared = join(home, "tools");
    write(join(shared, "notes.txt"), "mine");
    write(join(shared, "other/project/main.c"), "mine");
    expect(install({ INSTL_HOME: shared }).status).toBe(0);

    const result = remove({ INSTL_YES: "1", CI: "true", INSTL_HOME: shared });
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("Removed     1 install");
    expect(result.stderr).toContain("~/tools stays");
    expect(existsSync(link())).toBe(false);
    expect(readdirSync(shared).sort()).toEqual(["notes.txt", "other"]);
    expect(readFileSync(join(shared, "other/project/main.c"), "utf8")).toBe("mine");
  });
});
