import { scriptCommand, scriptUrl } from "./generate";
import type { Action, Platform } from "./request";

export interface PlatformCommand {
  platform: Platform;
  /** Display name: Linux, macOS, Windows. */
  name: string;
  command: string;
  url: string;
}

export const platformNames: Record<Platform, string> = { linux: "Linux", macos: "macOS", windows: "Windows" };

interface CommandOptions {
  origin?: string;
  action?: Action;
  verbose?: boolean;
  version?: string;
}

/** The install (or uninstall) command for every platform. */
export function commandsFor(owner: string, repo: string, { origin = "https://instl.sh", action = "install", verbose = false, version }: CommandOptions = {}): PlatformCommand[] {
  return (["linux", "macos", "windows"] as const).map((platform) => {
    const request = { owner, repo, platform, action, verbose, origin, ...(version ? { version } : {}) };
    return { platform, name: platformNames[platform], command: scriptCommand(request), url: scriptUrl(request) };
  });
}
