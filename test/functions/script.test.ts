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
    const response = serve("https://installer.dev/cli/cli/Install.sh?version=v2.0.0");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(await response.text()).toBe(
      generateScript({ owner: "cli", repo: "cli", platform: "unix", action: "install", verbose: false, version: "v2.0.0", origin: "https://installer.dev" }),
    );
  });

  it.each([
    ["https://installer.dev/cli/cli/install.ps1/verbose", "$InstlVerbose = if ($env:INSTL_VERBOSE) { $env:INSTL_VERBOSE -eq '1' } else { $true }"],
    ["https://installer.dev/cli/cli/install.sh/uninstall", "Uninstaller for github.com/cli/cli"],
    ["https://un.instl.sh/cli/cli/install.sh", "Uninstaller for github.com/cli/cli"],
    ["https://installer.dev/cli/cli/linux", "curl -fsSL https://installer.dev/cli/cli/install.sh | sh"],
    ["https://installer.dev/cli/cli/windows/verbose", "irm https://installer.dev/cli/cli/install.ps1/verbose | iex"],
  ])("serves %s", async (url, text) => {
    const response = serve(url);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(text);
  });

  it("answers an invalid request with a script that fails", async () => {
    const response = serve("https://installer.dev/cli/cli/plan9");
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('unknown script "plan9"');
    expect(waitUntil).not.toHaveBeenCalled();
  });

  it.each([
    ["install.sh", "unix"],
    ["install.ps1", "windows"],
    ["macos", "macos"],
  ])("counts an install of /%s as %s after the response", async (file, platform) => {
    vi.stubEnv("DATABASE_URL", "postgres://stats");
    serve(`https://instl.sh/Cli/cli/${file}`);
    await settle();
    expect(recordInstall).toHaveBeenCalledExactlyOnceWith("postgres://stats", expect.objectContaining({ owner: "Cli", repo: "cli", platform }));
  });

  it("counts no browser, no uninstall, and nothing without a database", async () => {
    serve("https://installer.dev/cli/cli/install.sh");
    vi.stubEnv("DATABASE_URL", "postgres://stats");
    serve("https://installer.dev/cli/cli/install.sh", "Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0");
    serve("https://installer.dev/cli/cli/install.sh/uninstall");
    await settle();
    expect(recordInstall).not.toHaveBeenCalled();
  });
});
