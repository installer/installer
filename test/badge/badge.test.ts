import { describe, expect, it } from "vitest";
import { badgeSearch, badgeValue, defaultBadgeParams, parseBadgeParams, renderBadge, resolveColor, textWidth } from "../../src/lib/badge/badge";

describe("renderBadge", () => {
  it("renders label and value with an accessible name", () => {
    const svg = renderBadge({ label: "installs", value: "1.2k" });
    expect(svg).toContain('aria-label="installs: 1.2k"');
    expect(svg).toContain(">installs</text>");
    expect(svg).toContain(">1.2k</text>");
    expect(svg).toContain('fill="#1a7f37"');
  });

  it("escapes user-provided labels", () => {
    const svg = renderBadge({ label: '<script>"x"</script>', value: "1" });
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&#60;script&#62;");
  });

  it("ignores colors that are not hex", () => {
    expect(renderBadge({ label: "a", value: "1", color: "red\" onload=\"x" })).toContain('fill="#1a7f37"');
  });

  it("grows with its text", () => {
    expect(textWidth("installs 12345")).toBeGreaterThan(textWidth("installs 1"));
  });
});

describe("badge styles", () => {
  it("renders the large style in capitals and 28px high", () => {
    const svg = renderBadge({ label: "installs", value: "1.2k", style: "for-the-badge" });
    expect(svg).toContain('height="28"');
    expect(svg).toContain(">INSTALLS</text>");
  });

  it("renders the count alone without a label", () => {
    const svg = renderBadge({ label: "", value: "1.2k", logo: false });
    expect(svg.match(/<text /g)).toHaveLength(1);
    expect(svg).toContain('aria-label="1.2k"');
  });

  it("uses dark text on light backgrounds", () => {
    expect(renderBadge({ label: "a", value: "1", color: "white", logo: false })).toContain('fill="#1f2328"');
  });

  it("draws the mark only when asked", () => {
    expect(renderBadge({ label: "a", value: "1", logo: true })).toContain('viewBox="296 208 432 624"');
    expect(renderBadge({ label: "a", value: "1", logo: false })).not.toContain("viewBox");
  });
});

describe("resolveColor", () => {
  it("accepts names and hex digits with or without #", () => {
    expect(resolveColor("blue")).toBe("#0969da");
    expect(resolveColor("FF8800")).toBe("#ff8800");
    expect(resolveColor("#f80")).toBe("#ff8800");
    expect(resolveColor("url(#x)")).toBeUndefined();
  });
});

describe("badge parameters", () => {
  it("round-trips through the query string", () => {
    const params = { ...defaultBadgeParams, label: "downloads", style: "flat-square" as const, platform: "linux" as const, period: "month" as const, color: "0969DA", logo: false };
    const search = badgeSearch(params);
    expect(search).toBe("?label=downloads&style=flat-square&platform=linux&period=month&color=0969da&logo=false");
    expect(parseBadgeParams(new URLSearchParams(search))).toEqual({ ...params, color: "0969da" });
  });

  it("leaves the defaults out of the URL", () => {
    expect(badgeSearch(defaultBadgeParams)).toBe("");
  });

  it("keeps an empty label", () => {
    expect(parseBadgeParams(new URLSearchParams("label=")).label).toBe("");
  });

  it("falls back to the default for invalid values", () => {
    expect(parseBadgeParams(new URLSearchParams("style=3d&color=nope&platform=bsd&period=year&label=" + "x".repeat(41)))).toEqual(defaultBadgeParams);
  });

  it("adds the period to the value", () => {
    expect(badgeValue(1234, "all")).toBe("1.2k");
    expect(badgeValue(87, "week")).toBe("87/week");
  });
});
