export interface BadgeOptions {
  label: string;
  value: string;
  /** Background of the value half, as a hex color. */
  color?: string;
}

const labelColor = "#363b42";
const defaultColor = "#1a7f37";
const fontSize = 11;
const padding = 6;

// Approximate advance widths of Verdana at 11px, the font badges render in
// on most systems. Close enough to size the halves; the text is centered.
function charWidth(char: string): number {
  if (" ".includes(char)) return 3.9;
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

function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/** Renders a flat two-part badge as an SVG document. */
export function renderBadge({ label, value, color = defaultColor }: BadgeOptions): string {
  const labelWidth = textWidth(label) + padding * 2;
  const valueWidth = textWidth(value) + padding * 2;
  const width = labelWidth + valueWidth;
  const safeLabel = escapeXml(label);
  const safeValue = escapeXml(value);
  const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : defaultColor;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${safeLabel}: ${safeValue}">
  <title>${safeLabel}: ${safeValue}</title>
  <clipPath id="r"><rect width="${width}" height="20" rx="3"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${labelWidth}" height="20" fill="${labelColor}"/>
    <rect x="${labelWidth}" width="${valueWidth}" height="20" fill="${safeColor}"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="${fontSize}">
    <text x="${labelWidth / 2}" y="14">${safeLabel}</text>
    <text x="${labelWidth + valueWidth / 2}" y="14">${safeValue}</text>
  </g>
</svg>
`;
}
