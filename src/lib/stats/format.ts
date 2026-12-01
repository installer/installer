import type { Platform } from "../instl";

/** Opacity of the accent color that stands for each platform in the stats charts. */
export const platformShade: Record<Platform, number> = { linux: 1, macos: 0.6, windows: 0.3 };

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
