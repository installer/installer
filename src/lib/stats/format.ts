import { commandPlatforms, type CommandPlatform, type ScriptPlatform } from "../instl";

/**
 * The platforms the stats pages show, one per script file. install.sh serves
 * Linux and macOS alike, so the counts of the older /linux and /macos URLs
 * join it.
 */
export const platformGroups: Record<CommandPlatform, readonly ScriptPlatform[]> = { unix: ["unix", "linux", "macos"], windows: ["windows"] };

/** Sums counts per script platform into the groups the stats pages show. */
export function groupCounts(counts: Record<ScriptPlatform, number>): Record<CommandPlatform, number> {
  return Object.fromEntries(commandPlatforms.map((group) => [group, platformGroups[group].reduce((sum, platform) => sum + counts[platform], 0)])) as Record<CommandPlatform, number>;
}

/** Opacity of the accent color that stands for each platform group in the stats charts. */
export const platformShade: Record<CommandPlatform, number> = { unix: 1, windows: 0.4 };

/** Compact count for badges and tight layouts: 999, 1.2k, 12k, 1.2M. */
export function compactCount(value: number): string {
  if (value < 1000) return String(value);
  const units = [
    { size: 1e9, suffix: "B" },
    { size: 1e6, suffix: "M" },
    { size: 1e3, suffix: "k" },
  ];
  for (const { size, suffix } of units) {
    if (value >= size) {
      const scaled = value / size;
      const text = scaled >= 100 ? Math.floor(scaled).toString() : (Math.floor(scaled * 10) / 10).toFixed(scaled >= 10 ? 0 : 1);
      return `${text.replace(/\.0$/, "")}${suffix}`;
    }
  }
  return String(value);
}

/** Full count with thousands separators: 12,345. */
export function fullCount(value: number): string {
  return value.toLocaleString("en-US");
}
