import { afterEach, describe, expect, it, vi } from "vitest";

const waitUntil = vi.hoisted(() => vi.fn<(promise: Promise<unknown>) => void>());
const recordInstall = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@vercel/functions", () => ({ waitUntil }));
vi.mock("../../src/lib/stats/record", () => ({ recordInstall }));

import { serveScript } from "../../src/functions/script";
import { generateScript } from "../../src/lib/instl";

function serve(url: string, userAgent = "curl/8.11.1") {
  return serveScript(new Request(url, { headers: { "User-Agent": userAgent } }));
}

/** Waits for the work the function left for after the response. */
async function settle() {
  await Promise.all(waitUntil.mock.calls.map(([promise]) => promise));
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("script function", () => {
  it("serves the script the generator builds for the route", async () => {
    const response = serve("https://installer.dev/cli/cli/Linux?version=v2.0.0");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(await response.text()).toBe(
      generateScript({ owner: "cli", repo: "cli", platform: "linux", action: "install", verbose: false, version: "v2.0.0", origin: "https://installer.dev" }),
    );
  });

  it.each([
    ["https://installer.dev/cli/cli/windows/verbose", "$InstlVerbose = if ($env:INSTL_VERBOSE) { $env:INSTL_VERBOSE -eq '1' } else { $true }"],
    ["https://installer.dev/cli/cli/linux/uninstall", "Uninstaller for github.com/cli/cli"],
    ["https://un.instl.sh/cli/cli/linux", "Uninstaller for github.com/cli/cli"],
  ])("serves %s", async (url, text) => {
    const response = serve(url);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(text);
  });

  it("answers an invalid request with a script that fails", async () => {
    const response = serve("https://installer.dev/cli/cli/plan9");
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('unknown platform "plan9"');
    expect(waitUntil).not.toHaveBeenCalled();
  });

  it("counts an install after the response", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://stats");
    serve("https://instl.sh/Cli/cli/macos");
    await settle();
    expect(recordInstall).toHaveBeenCalledExactlyOnceWith("postgres://stats", expect.objectContaining({ owner: "Cli", repo: "cli", platform: "macos" }));
  });

  it("counts no browser, no uninstall, and nothing without a database", async () => {
    serve("https://installer.dev/cli/cli/linux");
    vi.stubEnv("DATABASE_URL", "postgres://stats");
    serve("https://installer.dev/cli/cli/linux", "Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0");
    serve("https://installer.dev/cli/cli/linux/uninstall");
    await settle();
    expect(recordInstall).not.toHaveBeenCalled();
  });
});
