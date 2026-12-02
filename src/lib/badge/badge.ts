import { scriptPlatforms, type ScriptPlatform } from "../instl/request";
import { compactCount } from "../stats/format";

/*
 * Install count badges. This module owns the badge query parameters, so the
 * endpoint and the badge builder on the site read and write the same URLs.
 * It has no server imports and runs in the browser too.
 */

export const badgeStyles = ["flat", "flat-square", "for-the-badge"] as const;
export type BadgeStyle = (typeof badgeStyles)[number];

/** Time window of the count: all time, or the last 30 or 7 days. */
export const badgePeriods = ["all", "month", "week"] as const;
export type BadgePeriod = (typeof badgePeriods)[number];

export const periodDays: Record<Exclude<BadgePeriod, "all">, number> = { month: 30, week: 7 };

/** Colors a badge accepts by name, in the order the badge builder shows them. */
export const namedColors = {
  green: "#1a7f37",
  blue: "#0969da",
  violet: "#8250df",
  orange: "#bc4c00",
  red: "#cf222e",
  gray: "#6e7781",
  slate: "#363b42",
  black: "#1f2328",
  white: "#ffffff",
} as const;
export type NamedColor = keyof typeof namedColors;

export const maxLabelLength = 40;

/** What a badge URL asks for. Colors stay as written: a name or hex digits. */
export interface BadgeParams {
  /** Left half. Empty shows the count alone. */
  label: string;
  style: BadgeStyle;
  color: string;
  labelColor: string;
  logo: boolean;
  /**
   * Count one platform instead of all of them. "unix" counts every Linux and
   * macOS install; "linux" and "macos" only those of the older URLs that name them.
   */
  platform: ScriptPlatform | undefined;
  period: BadgePeriod;
}

export const defaultBadgeParams: BadgeParams = {
  label: "installs",
  style: "flat",
  color: "green",
  labelColor: "slate",
  logo: true,
  platform: undefined,
  period: "all",
};

/** A named color or hex digits, with or without "#", as a "#rrggbb" color. */
export function resolveColor(value: string): string | undefined {
  const name = value.trim().toLowerCase();
  if (name in namedColors) return namedColors[name as NamedColor];
  const hex = name.replace(/^#/, "");
  if (/^[0-9a-f]{6}$/.test(hex)) return `#${hex}`;
  if (/^[0-9a-f]{3}$/.test(hex)) return `#${[...hex].map((c) => c + c).join("")}`;
  return undefined;
}

/**
 * Reads badge parameters from a query string. Badges sit in READMEs, so an
 * invalid value falls back to its default instead of failing.
 */
export function parseBadgeParams(search: URLSearchParams): BadgeParams {
  const params = { ...defaultBadgeParams };
  const label = search.get("label");
  if (label !== null && label.trim().length <= maxLabelLength) params.label = label.trim();
  const style = search.get("style");
  if (style && (badgeStyles as readonly string[]).includes(style)) params.style = style as BadgeStyle;
  const color = search.get("color");
  if (color && resolveColor(color)) params.color = color;
  const labelColor = search.get("labelColor");
  if (labelColor && resolveColor(labelColor)) params.labelColor = labelColor;
  const logo = search.get("logo");
  if (logo === "false" || logo === "0") params.logo = false;
  const platform = search.get("platform");
  if (platform && (scriptPlatforms as readonly string[]).includes(platform)) params.platform = platform as ScriptPlatform;
  const period = search.get("period");
  if (period && (badgePeriods as readonly string[]).includes(period)) params.period = period as BadgePeriod;
  return params;
}

/** The query string for these parameters, without the defaults. Empty or "?…". */
export function badgeSearch(params: BadgeParams): string {
  const search = new URLSearchParams();
  const d = defaultBadgeParams;
  if (params.label !== d.label) search.set("label", params.label);
  if (params.style !== d.style) search.set("style", params.style);
  if (params.platform) search.set("platform", params.platform);
  if (params.period !== d.period) search.set("period", params.period);
  if (params.color.toLowerCase() !== d.color) search.set("color", params.color.replace(/^#/, "").toLowerCase());
  if (params.labelColor.toLowerCase() !== d.labelColor) search.set("labelColor", params.labelColor.replace(/^#/, "").toLowerCase());
  if (!params.logo) search.set("logo", "false");
  const query = search.toString();
  return query ? `?${query}` : "";
}

/** The value half: "1.2k", or "1.2k/month" for a window. */
export function badgeValue(count: number, period: BadgePeriod): string {
  return period === "all" ? compactCount(count) : `${compactCount(count)}/${period}`;
}

export interface BadgeOptions {
  label: string;
  value: string;
  style?: BadgeStyle;
  /** Background of the value half. Any color resolveColor accepts. */
  color?: string;
  labelColor?: string;
  logo?: boolean;
}

interface Metrics {
  height: number;
  fontSize: number;
  baseline: number;
  padding: number;
  radius: number;
  letterSpacing: number;
  bold: boolean;
  logoHeight: number;
}

const metrics: Record<BadgeStyle, Metrics> = {
  flat: { height: 20, fontSize: 11, baseline: 14, padding: 6, radius: 3, letterSpacing: 0, bold: false, logoHeight: 12 },
  "flat-square": { height: 20, fontSize: 11, baseline: 14, padding: 6, radius: 0, letterSpacing: 0, bold: false, logoHeight: 12 },
  "for-the-badge": { height: 28, fontSize: 10, baseline: 18, padding: 11, radius: 0, letterSpacing: 1.1, bold: true, logoHeight: 14 },
};

// The instl mark (the arrow onto a bar from the site header) and its aspect ratio.
const markViewBox = "296 208 432 624";
const markRatio = 432 / 624;
const logoGap = 5;

// Approximate advance widths of Verdana at 11px, the font badges render in
// on most systems. The text gets textLength, so other fonts fit the same box.
function charWidth(char: string): number {
  if (char === " ") return 3.9;
  if ("iljI.,:;'|!".includes(char)) return 3.6;
  if ("ftr()[]/".includes(char)) return 4.6;
  if ("mwMW%".includes(char)) return 10.2;
  if (/[0-9]/.test(char)) return 7;
  if (/[A-Z]/.test(char)) return 7.6;
  return 6.6;
}

export function textWidth(text: string): number {
  let width = 0;
  for (const char of text) width += charWidth(char);
  return Math.round(width);
}

function styledTextWidth(text: string, m: Metrics): number {
  const scale = (m.fontSize / 11) * (m.bold ? 1.08 : 1);
  return Math.round(textWidth(text) * scale + m.letterSpacing * Math.max(0, [...text].length - 1));
}

function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** White text on dark backgrounds, near-black text on light ones. */
function textColorOn(background: string): string {
  return contrast(background, "#ffffff") >= contrast(background, "#1f2328") ? "#ffffff" : "#1f2328";
}

interface Segment {
  text: string;
  background: string;
  logo: boolean;
}

/** Renders a badge as an SVG document. */
export function renderBadge({ label, value, style = "flat", color = "green", labelColor = "slate", logo = false }: BadgeOptions): string {
  const m = metrics[style];
  const transform = (text: string) => (style === "for-the-badge" ? text.toUpperCase() : text);
  const valueBackground = resolveColor(color) ?? namedColors.green;
  const labelBackground = resolveColor(labelColor) ?? namedColors.slate;

  const segments: Segment[] = [];
  if (label) segments.push({ text: transform(label), background: labelBackground, logo });
  segments.push({ text: transform(value), background: valueBackground, logo: logo && !label });

  const logoWidth = Math.round(m.logoHeight * markRatio);
  let x = 0;
  const shapes: string[] = [];
  const texts: string[] = [];
  for (const segment of segments) {
    const textLength = styledTextWidth(segment.text, m);
    const logoSpace = segment.logo ? logoWidth + logoGap : 0;
    const width = textLength + logoSpace + m.padding * 2;
    const foreground = textColorOn(segment.background);
    shapes.push(`<rect x="${x}" width="${width}" height="${m.height}" fill="${segment.background}"/>`);
    if (segment.logo) {
      // The bar keeps the brand green where it stands out, else the text color.
      const green = luminance(segment.background) > 0.4 ? namedColors.green : "#3fb950";
      const bar = contrast(green, segment.background) >= 2 ? green : foreground;
      const y = (m.height - m.logoHeight) / 2;
      shapes.push(
        `<svg x="${x + m.padding}" y="${y}" width="${logoWidth}" height="${m.logoHeight}" viewBox="${markViewBox}"><path fill="${foreground}" d="M464 208h96v300h-96zM296 468h432L512 684z"/><path fill="${bar}" d="M296 744h432v88H296z"/></svg>`,
      );
    }
    const center = x + logoSpace + m.padding + textLength / 2;
    texts.push(
      `<text x="${center}" y="${m.baseline}" fill="${foreground}" textLength="${textLength}">${escapeXml(segment.text)}</text>`,
    );
    x += width;
  }

  const name = escapeXml(label ? `${label}: ${value}` : value);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${x}" height="${m.height}" role="img" aria-label="${name}">
  <title>${name}</title>
  <clipPath id="r"><rect width="${x}" height="${m.height}" rx="${m.radius}"/></clipPath>
  <g clip-path="url(#r)">
    ${shapes.join("\n    ")}
  </g>
  <g text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="${m.fontSize}"${m.bold ? ' font-weight="bold"' : ""}>
    ${texts.join("\n    ")}
  </g>
</svg>
`;
}
