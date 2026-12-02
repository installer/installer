import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import { build } from "vite";
import { getRuntime } from "@astrojs/vercel";

/** The Astro routes that the script function answers in production. */
const scriptRoutes = ["/[owner]/[repo]/[platform]", "/[owner]/[repo]/[platform]/verbose", "/[owner]/[repo]/[platform]/uninstall"];

/**
 * Where the script function runs: Vercel sends a request to the nearest of
 * these. Five regions is the limit of the Pro plan. The Astro function stays
 * in fra1 (vercel.json), next to the database, which a script response never
 * waits for.
 */
const regions = ["fra1", "iad1", "sfo1", "gru1", "sin1"];

const functionName = "_script";

/**
 * Serves the repository script routes from a Vercel function of their own
 * (src/functions/script.ts) that runs near the caller. The integration
 * bundles the function into the Vercel output and points the routes that the
 * adapter wrote for the Astro function at it. Their place in the route list
 * stays, so every route that won over a script route still does. Runs after
 * the adapter, which writes config.json in its own build:done hook.
 */
export default function scriptFunction(): AstroIntegration {
  let root: URL;
  let define: Record<string, unknown> | undefined;
  const sources = new Set<string>();
  return {
    name: "installer:script-function",
    hooks: {
      "astro:config:done": ({ config }) => {
        root = config.root;
        define = config.vite.define;
      },
      "astro:routes:resolved": ({ routes }) => {
        sources.clear();
        for (const route of routes) {
          // The adapter writes the pattern without the escapes before slashes.
          if (scriptRoutes.includes(route.pattern)) sources.add(route.patternRegex.source.replaceAll("\\/", "/"));
        }
      },
      "astro:build:done": async ({ logger }) => {
        const file = new URL("./.vercel/output/config.json", root);
        let config: { routes?: { src?: string; dest?: string }[] };
        try {
          config = JSON.parse(await readFile(file, "utf8")) as typeof config;
        } catch {
          logger.warn("no Vercel output found, the script routes stay on the Astro function");
          return;
        }
        const moved = (config.routes ?? []).filter((route) => route.src !== undefined && sources.has(route.src) && route.dest !== undefined);
        // A silent miss would send every install through fra1.
        if (moved.length !== scriptRoutes.length) {
          throw new Error(`expected ${scriptRoutes.length} script routes in the Vercel output, found ${moved.length}`);
        }
        const functionDir = new URL(`./.vercel/output/functions/${functionName}.func/`, root);
        await mkdir(functionDir, { recursive: true });
        await build({
          configFile: false,
          root: fileURLToPath(root),
          logLevel: "warn",
          define,
          // Vercel deploys the directory as it is and installs no packages.
          ssr: { noExternal: true },
          build: {
            ssr: "src/functions/script.ts",
            outDir: fileURLToPath(functionDir),
            emptyOutDir: true,
            copyPublicDir: false,
            rollupOptions: { output: { format: "esm", entryFileNames: "index.mjs", chunkFileNames: "[name]-[hash].mjs" } },
          },
        });
        const functionConfig = { runtime: getRuntime(process, logger), handler: "index.mjs", launcherType: "Nodejs", supportsResponseStreaming: true, regions };
        await writeFile(new URL("./.vc-config.json", functionDir), JSON.stringify(functionConfig, null, 2));
        for (const route of moved) route.dest = functionName;
        await writeFile(file, JSON.stringify(config, null, 2));
        logger.info(`moved ${moved.length} script routes to their own function in ${regions.length} regions`);
      },
    },
  };
}
