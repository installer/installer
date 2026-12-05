import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { repoCommands, scriptOptions } from "../src/lib/instl";
import { openApiSpec } from "../src/lib/openapi";

const apiDir = join(import.meta.dirname, "../src/pages/api");

/** The URL paths of the API routes, in OpenAPI notation, without the legacy v1 routes, the spec itself and the catch-all for unknown paths. */
function routePaths(): string[] {
  return readdirSync(apiDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => "/api/" + relative(apiDir, join(entry.parentPath, entry.name)).replace(/\.ts$/, "").replaceAll(/\[(\w+)\]/g, "{$1}"))
    .filter((path) => !path.startsWith("/api/v1/") && path !== "/api/openapi.json" && path !== "/api/[...path]")
    .sort();
}

const schemas = openApiSpec.components.schemas;

describe("openApiSpec", () => {
  it("describes every API route and no other", () => {
    expect(Object.keys(openApiSpec.paths).sort()).toEqual(routePaths());
  });

  it("documents the 429 of the firewall rate limit on every operation", () => {
    for (const path of Object.values(openApiSpec.paths)) expect(path.get.responses).toHaveProperty("429");
  });

  it("requires exactly the fields of the commands and options responses", () => {
    expect(Object.keys(repoCommands("installer", "demo")).sort()).toEqual([...schemas.RepositoryCommands.required].sort());
    expect(Object.keys(scriptOptions("https://installer.dev")).sort()).toEqual([...schemas.ScriptOptions.required].sort());
    expect(Object.keys(scriptOptions("https://installer.dev").environment[0]!).sort()).toEqual([...schemas.EnvironmentVariable.required].sort());
  });
});

describe("Error schema", () => {
  it("requires exactly the fields of an error response and lists its code", async () => {
    const { jsonError } = await import("../src/lib/server/http");
    for (const status of [400, 404, 503] as const) {
      const body = (await jsonError(status, "message").json()) as { code: string };
      expect(Object.keys(body).sort()).toEqual([...schemas.Error.required].sort());
      expect(schemas.Error.properties.code.enum).toContain(body.code);
    }
  });
});
