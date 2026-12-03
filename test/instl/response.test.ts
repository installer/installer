import { describe, expect, it } from "vitest";
import { generateMachineScript, generateScript } from "../../src/lib/instl";
import { machineScriptResponse, repoScriptResponse } from "../../src/lib/instl/response";

describe("repository script response", () => {
  const params = { owner: "installer", repo: "demo", platform: "install.sh" };
  const route = { action: "install", verbose: false } as const;

  it("bakes the version and the file match of the query into the script", async () => {
    const result = repoScriptResponse(new URL("https://installer.dev/installer/demo/install.sh?version=v1.0.0&match=musl"), params, route);
    expect(await result?.response.text()).toBe(
      generateScript({ ...params, platform: "unix", ...route, version: "v1.0.0", match: "musl", origin: "https://installer.dev" }),
    );
  });

  it("answers an invalid file match with a script that fails", async () => {
    const result = repoScriptResponse(new URL("https://installer.dev/installer/demo/install.sh?match=a$b"), params, route);
    expect(result?.response.status).toBe(404);
    expect(await result?.response.text()).toContain("is not a valid file match");
  });
});

describe("machine script response", () => {
  it.each([
    ["https://update.installer.dev/install.sh", "update", "unix"],
    ["https://un.instl.sh/Install.PS1", "remove", "windows"],
    ["https://update.installer.dev/linux", "update", "linux"],
    ["https://remove.installer.dev/macos", "remove", "macos"],
  ] as const)("serves %s", async (url, action, platform) => {
    const response = machineScriptResponse(new URL(url), new URL(url).pathname.slice(1));
    expect(response?.status).toBe(200);
    expect(await response?.text()).toBe(generateMachineScript({ action, platform, origin: "https://installer.dev" }));
  });

  it("answers an unknown script with a script that fails", async () => {
    const response = machineScriptResponse(new URL("https://update.installer.dev/plan9"), "plan9");
    expect(response?.status).toBe(404);
    expect(await response?.text()).toContain('unknown script "plan9"');
  });

  it.each(["https://installer.dev/install.sh", "https://instl.sh/install.sh", "http://localhost:4321/install.sh"])("serves nothing on %s", (url) => {
    expect(machineScriptResponse(new URL(url), "install.sh")).toBeUndefined();
  });
});
