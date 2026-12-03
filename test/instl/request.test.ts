import { describe, expect, it } from "vitest";
import { isValidMatch, isValidOwner, isValidRepo, isValidVersion, parseScriptRequest } from "../../src/lib/instl";

const origin = "https://installer.dev";

describe("parseScriptRequest", () => {
  it("accepts a regular request", () => {
    const result = parseScriptRequest({ owner: "installer", repo: "demo", platform: "install.sh", origin });
    expect(result).toEqual({
      ok: true,
      value: { owner: "installer", repo: "demo", platform: "unix", action: "install", verbose: false, origin },
    });
  });

  it.each([
    ["install.sh", "unix"],
    ["INSTALL.SH", "unix"],
    ["install.ps1", "windows"],
    ["linux", "linux"],
    ["macOS", "macos"],
    ["windows", "windows"],
  ])("reads %s as %s", (segment, platform) => {
    const result = parseScriptRequest({ owner: "a", repo: "b", platform: segment, origin });
    expect(result.ok && result.value.platform).toBe(platform);
  });

  it("keeps a pinned version and drops 'latest'", () => {
    const pinned = parseScriptRequest({ owner: "a", repo: "b", platform: "macos", version: "cli/v1.2.0", origin });
    expect(pinned.ok && pinned.value.version).toBe("cli/v1.2.0");
    const latest = parseScriptRequest({ owner: "a", repo: "b", platform: "macos", version: "latest", origin });
    expect(latest.ok && "version" in latest.value).toBe(false);
  });

  it("keeps a file match and drops an empty one", () => {
    const matched = parseScriptRequest({ owner: "a", repo: "b", platform: "install.sh", match: " musl,static ", origin });
    expect(matched.ok && matched.value.match).toBe("musl,static");
    const empty = parseScriptRequest({ owner: "a", repo: "b", platform: "install.sh", match: "", origin });
    expect(empty.ok && "match" in empty.value).toBe(false);
  });

  it.each([
    ["unknown platform", { owner: "a", repo: "b", platform: "solaris" }],
    ["other script file", { owner: "a", repo: "b", platform: "install.bat" }],
    ["platform name of a script", { owner: "a", repo: "b", platform: "unix" }],
    ["shell in the owner", { owner: "$(id)", repo: "b", platform: "linux" }],
    ["quote in the repo", { owner: "a", repo: "b'c", platform: "linux" }],
    ["quote in the version", { owner: "a", repo: "b", platform: "linux", version: "v1'2" }],
    ["quote in the match", { owner: "a", repo: "b", platform: "linux", match: "mu'sl" }],
  ])("rejects %s", (_, raw) => {
    expect(parseScriptRequest({ ...raw, origin }).ok).toBe(false);
  });
});

describe("validators", () => {
  it.each(["installer", "MarvinJWendt", "a", "a-b-c", "x".repeat(39)])("owner %s is valid", (owner) => {
    expect(isValidOwner(owner)).toBe(true);
  });

  it.each(["", "-a", "a-", "a--b", "a_b", "x".repeat(40), "a/b"])("owner %s is invalid", (owner) => {
    expect(isValidOwner(owner)).toBe(false);
  });

  it.each(["demo", "instl.sh", "my_repo", ".github", "a-b.c_d"])("repo %s is valid", (repo) => {
    expect(isValidRepo(repo)).toBe(true);
  });

  it.each(["", ".", "..", "a b", "a/b", "a;b", "x".repeat(101)])("repo %s is invalid", (repo) => {
    expect(isValidRepo(repo)).toBe(false);
  });

  it.each(["v1.2.3", "1.0", "cli/v2.0.0", "v1.0.0+build.1"])("version %s is valid", (version) => {
    expect(isValidVersion(version)).toBe(true);
  });

  it.each(["v1 2", "v1;2", "v1$x", "../etc", "v1'2", '"v1"'])("version %s is invalid", (version) => {
    expect(isValidVersion(version)).toBe(false);
  });

  it.each(["musl", "MUSL", "extended,musl", "x86_64-unknown-linux-musl", "c++"])("match %s is valid", (match) => {
    expect(isValidMatch(match)).toBe(true);
  });

  it.each(["", ",", "musl,", ",musl", "a,,b", "mu sl", "*musl", "a/b", "a\\b", "x".repeat(129)])("match %s is invalid", (match) => {
    expect(isValidMatch(match)).toBe(false);
  });
});
