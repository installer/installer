import { spawnSync, type SpawnSyncOptions } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const root = join(import.meta.dirname, "..");
export const templates = join(root, "src/lib/instl/templates");
export const fixtures = join(root, "test/fixtures");

/** Absolute path of an executable on PATH, or undefined. */
export function which(name: string): string | undefined {
  const result = spawnSync("sh", ["-c", `command -v "$1"`, "sh", name], { encoding: "utf8" });
  const path = result.stdout.trim();
  return result.status === 0 && path ? path : undefined;
}

/** PowerShell for the Windows script tests: $PWSH, or pwsh on PATH. */
export const pwsh = process.env.PWSH ?? which("pwsh");

export function run(command: string, args: string[], options: SpawnSyncOptions & { input?: string } = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", ...options });
  return {
    status: result.status,
    stdout: String(result.stdout ?? ""),
    stderr: String(result.stderr ?? ""),
  };
}

export interface FixtureRelease {
  tag_name: string;
  assets: { name: string; size: number; digest: string | null; browser_download_url: string }[];
}

export function readRelease(name: string): FixtureRelease {
  return JSON.parse(readFileSync(join(fixtures, "releases", `${name}.json`), "utf8")) as FixtureRelease;
}
