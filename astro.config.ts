import mdx from "@astrojs/mdx";
import react from "@astrojs/react";
import vercel from "@astrojs/vercel";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, envField } from "astro/config";
import { powershellCommands } from "./src/lib/docs/shiki-powershell";

export default defineConfig({
  site: "https://instl.sh",
  trailingSlash: "never",
  adapter: vercel({ webAnalytics: { enabled: true } }),
  integrations: [react(), mdx()],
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
  },
});
