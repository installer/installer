import mdx from "@astrojs/mdx";
import react from "@astrojs/react";
import vercel from "@astrojs/vercel";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, envField } from "astro/config";
import scriptFunction from "./src/integrations/script-function";
import scriptHosts from "./src/integrations/script-hosts";
import { buildVersion } from "./src/integrations/version";
import { powershellCommands } from "./src/lib/docs/shiki-powershell";

export default defineConfig({
  site: "https://installer.dev",
  trailingSlash: "never",
  security: {
    // Lets the request URL carry the real host, which picks the script on
    // the script subdomains (src/lib/instl/hosts.ts).
    allowedDomains: [{ hostname: "installer.dev" }, { hostname: "*.installer.dev" }, { hostname: "instl.sh" }, { hostname: "*.instl.sh" }],
  },
  adapter: vercel({ webAnalytics: { enabled: true } }),
  integrations: [react(), mdx(), scriptHosts(), scriptFunction()],
  markdown: {
    shikiConfig: {
      themes: { light: "github-light", dark: "github-dark" },
      defaultColor: false,
      transformers: [powershellCommands],
    },
  },
  redirects: {
    "/documentation": "/docs",
    "/tos": "/terms",
  },
  env: {
    schema: {
      // Pooled Postgres URL (PgBouncer, transaction mode). Without it the
      // site serves scripts but neither counts nor shows installs.
      DATABASE_URL: envField.string({ context: "server", access: "secret", optional: true }),
    },
  },
  vite: {
    plugins: [tailwindcss()],
    // The script function's own build reuses these (src/integrations/script-function.ts).
    define: { __INSTL_VERSION__: JSON.stringify(await buildVersion()) },
    // Script subdomains in development: curl -H "Host: un.installer.dev" localhost:4321/OWNER/REPO/linux
    server: { allowedHosts: [".installer.dev", ".instl.sh"] },
  },
});
