import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { scriptEndpoints } from "../../src/lib/docs/scripts";

const page = (id: string) => readFileSync(new URL(`../../src/content/docs/${id}.mdx`, import.meta.url), "utf8");
const snapshotLines = (name: string) => readFileSync(new URL(`../instl/__snapshots__/${name}`, import.meta.url), "utf8").split("\n").length - 1;

/** Heading ids as Astro generates them for the plain headings in these pages. */
const headingIds = (source: string) => [...source.matchAll(/^#{2,3} (.+)$/gm)].map(([, text]) => text!.toLowerCase().replaceAll(" ", "-"));

describe("scriptEndpoints", () => {
  it.each(scriptEndpoints)("$name links to a heading that exists", ({ page: id, anchor }) => {
    const source = page(id);
    if (anchor) expect(headingIds(source)).toContain(anchor);
  });

  it.each([
    ["Install", "install"],
    ["Update", "update"],
    ["Uninstall", "uninstall"],
    ["Remove all", "remove"],
  ])("%s counts the lines of the %s snapshots", (name, file) => {
    const endpoint = scriptEndpoints.find((e) => e.name === name);
    expect(endpoint?.lines).toEqual({ unix: snapshotLines(`${file}.sh`), windows: snapshotLines(`${file}.ps1`) });
  });
});
