import { describe, expect, it } from "vitest";
import { acceptsMarkdown, agentRoutes, apiCatalog, homeMarkdown, llmsTxt, notFoundMarkdown, softwareSchema, type AgentRoute, type DocLink } from "../src/lib/agents";
import { jsonError } from "../src/lib/server/http";

const docs: DocLink[] = [
  { path: "/docs", title: "Getting started", description: "Install a GitHub release with one command." },
  { path: "/docs/api", title: "installer API", description: "Read install counts as JSON." },
];

/** What the routes do with a request for the start page: the file served and the response headers. */
function route(path: string, accept: string): { dest: string; headers: Record<string, string> } {
  const result = { dest: path, headers: {} as Record<string, string> };
  for (const r of agentRoutes() as AgentRoute[]) {
    if (!new RegExp(r.src).test(result.dest)) continue;
    if (r.has && !r.has.every((h) => h.key === "accept" && new RegExp(`^${h.value}$`).test(accept))) continue;
    Object.assign(result.headers, r.headers);
    if (r.dest) result.dest = r.dest;
    if (!r.continue) break;
  }
  return result;
}

describe("acceptsMarkdown", () => {
  it("takes any Accept header that lists text/markdown", () => {
    expect(acceptsMarkdown("text/markdown")).toBe(true);
    expect(acceptsMarkdown("text/html;q=0.5, Text/Markdown")).toBe(true);
    expect(acceptsMarkdown("text/html,application/xhtml+xml,*/*;q=0.8")).toBe(false);
    expect(acceptsMarkdown(null)).toBe(false);
  });
});

describe("llms.txt", () => {
  const text = llmsTxt(docs);
  const lines = text.split("\n");

  it("opens with the title and a summary in a blockquote", () => {
    expect(lines[0]).toBe("# installer");
    expect(lines[2]).toMatch(/^> \S/);
  });

  it("has one H1, and only link lists below each H2", () => {
    expect(lines.filter((line) => line.startsWith("# "))).toHaveLength(1);
    const sections = text.split(/^## .*$/m).slice(1);
    expect(sections.length).toBeGreaterThan(0);
    for (const section of sections) {
      for (const line of section.split("\n").filter(Boolean)) expect(line).toMatch(/^- \[[^\]]+\]\(https:\/\/[^)]+\): \S/);
    }
  });

  it("says when to use installer before the first section", () => {
    expect(text.slice(0, text.indexOf("\n## "))).toContain("When to use installer:");
  });

  it("links every docs page and the API description", () => {
    expect(text).toContain("- [installer API](https://installer.dev/docs/api): Read install counts as JSON.");
    expect(text).toContain("(https://installer.dev/openapi.json)");
  });
});

describe("homeMarkdown", () => {
  it("carries the guidance for agents under headings", () => {
    const text = homeMarkdown(docs);
    for (const heading of ["# installer", "## When to use installer", "## When not to use installer", "## How to call it"]) expect(text).toContain(`${heading}\n`);
    expect(text).toContain("curl -fsSL https://installer.dev/OWNER/REPO/install.sh | sh");
    expect(text).toContain("(https://installer.dev/docs)");
  });
});

describe("notFoundMarkdown", () => {
  it("names the path and links to llms.txt, the docs and the sitemap", () => {
    const text = notFoundMarkdown("/no/such`page");
    expect(text).toContain("`/no/suchpage` does not exist");
    for (const url of ["https://installer.dev/llms.txt", "https://installer.dev/docs", "https://installer.dev/sitemap.xml"]) expect(text).toContain(`(${url})`);
  });
});

describe("agent routes", () => {
  it("serves the Markdown start page to a request that lists text/markdown", () => {
    const { dest, headers } = route("/", "text/markdown, text/html;q=0.8");
    expect(dest).toBe("/index.md");
    expect(headers).toMatchObject({ "Content-Type": "text/markdown; charset=utf-8", Vary: "Accept" });
  });

  it("keeps the HTML start page for every other request, with Vary: Accept", () => {
    const { dest, headers } = route("/", "text/html,application/xhtml+xml,*/*;q=0.8");
    expect(dest).toBe("/");
    expect(headers.Vary).toBe("Accept");
    expect(headers).not.toHaveProperty("Content-Type");
  });

  it("leaves every other page alone", () => {
    expect(route("/docs", "text/markdown")).toEqual({ dest: "/docs", headers: {} });
  });
});

describe("apiCatalog", () => {
  it("is a linkset that points at the API description and the docs", () => {
    expect(apiCatalog()).toEqual({
      linkset: [
        {
          anchor: "https://installer.dev/api",
          "service-desc": [{ href: "https://installer.dev/openapi.json", type: "application/json" }],
          "service-doc": [{ href: "https://installer.dev/docs/api", type: "text/html" }],
        },
      ],
    });
  });
});

describe("softwareSchema", () => {
  it("identifies the site as a free SoftwareApplication", () => {
    expect(softwareSchema).toMatchObject({ "@type": "SoftwareApplication", name: "installer", url: "https://installer.dev", offers: { price: "0" } });
  });
});

describe("jsonError", () => {
  it("answers with the message, a code, a hint and the docs", async () => {
    const response = jsonError(404, "No such API endpoint.");
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(await response.json()).toEqual({
      error: "No such API endpoint.",
      code: "not_found",
      hint: "Check the path against the API description at https://installer.dev/openapi.json.",
      docs: "https://installer.dev/docs/api#errors",
    });
  });
});
