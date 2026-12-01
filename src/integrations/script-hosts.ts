import { readFile, writeFile } from "node:fs/promises";
import type { AstroIntegration } from "astro";
import { scriptHostRoutes } from "../lib/instl/hosts";

/**
 * Adds the script subdomain routes to the Vercel output. They go first, so
 * they apply before the static files. The adapter writes config.json in its
 * own build:done hook, which runs before this one because Astro puts the
 * adapter at the front of the integrations.
 */
export default function scriptHosts(): AstroIntegration {
  let root: URL;
  return {
    name: "instl:script-hosts",
    hooks: {
      "astro:config:done": ({ config }) => {
        root = config.root;
      },
      "astro:build:done": async ({ logger }) => {
        const file = new URL("./.vercel/output/config.json", root);
        let config: { routes?: unknown[] };
        try {
          config = JSON.parse(await readFile(file, "utf8")) as { routes?: unknown[] };
        } catch {
          logger.warn("no Vercel output found, the script subdomain routes were not added");
          return;
        }
        const routes = scriptHostRoutes();
        config.routes = [...routes, ...(config.routes ?? [])];
        await writeFile(file, JSON.stringify(config, null, 2));
        logger.info(`added ${routes.length} script subdomain route(s)`);
      },
    },
  };
}
