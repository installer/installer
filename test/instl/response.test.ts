import { describe, expect, it } from "vitest";
import { generateMachineScript } from "../../src/lib/instl";
import { machineScriptResponse } from "../../src/lib/instl/response";

describe("machine script response", () => {
  it.each([
    ["https://update.installer.dev/linux", "update", "linux"],
    ["https://un.instl.sh/Windows", "remove", "windows"],
    ["https://remove.installer.dev/macos", "remove", "macos"],
  ] as const)("serves %s", async (url, action, platform) => {
    const response = machineScriptResponse(new URL(url), new URL(url).pathname.slice(1));
    expect(response?.status).toBe(200);
    expect(await response?.text()).toBe(generateMachineScript({ action, platform, origin: "https://installer.dev" }));
  });

  it("answers an unknown platform with a script that fails", async () => {
    const response = machineScriptResponse(new URL("https://update.installer.dev/plan9"), "plan9");
    expect(response?.status).toBe(404);
    expect(await response?.text()).toContain('unknown platform "plan9"');
  });

  it.each(["https://installer.dev/linux", "https://instl.sh/linux", "http://localhost:4321/linux"])("serves nothing on %s", (url) => {
    expect(machineScriptResponse(new URL(url), "linux")).toBeUndefined();
  });
});
