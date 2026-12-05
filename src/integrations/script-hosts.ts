import { readFile, writeFile } from "node:fs/promises";
import type { AstroIntegration } from "astro";
import { agentRoutes } from "../lib/agents";
import { hostRoutes } from "../lib/instl/hosts";

/**
 * Adds the host routes for the script subdomains and the short domain, and the
 * Markdown routes of the start page (src/lib/agents.ts), to the Vercel output. They go first, so they apply before the static files. The adapter writes config.json in its
 * own build:done hook, which runs before this one because Astro puts the
 * adapter at the front of the integrations.
 */
export default function scriptHosts(): AstroIntegration {
  let root: URL;
  return {
    name: "installer:hosts",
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
          logger.warn("no Vercel output found, the host routes were not added");
          return;
        }
        // The host routes come first: only the primary domain negotiates its start page.
        const routes = [...hostRoutes(), ...agentRoutes()];
        config.routes = [...routes, ...(config.routes ?? [])];
        await writeFile(file, JSON.stringify(config, null, 2));
        logger.info(`added ${routes.length} host and Markdown routes`);
      },
    },
  };
}
