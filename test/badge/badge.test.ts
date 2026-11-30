import { describe, expect, it } from "vitest";
import { renderBadge, textWidth } from "../../src/lib/badge/badge";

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
