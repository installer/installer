import { defineConfig } from "vitest/config";
import base from "./vitest.config.ts";

export default defineConfig({
  define: base.define,
  test: {
    include: ["test/e2e/**/*.test.ts"],
    // Every step on its own line, and in GitHub Actions an annotation for a failed one.
    reporters: process.env.GITHUB_ACTIONS === "true" ? ["verbose", "github-actions"] : ["verbose"],
    // Each step downloads from GitHub.
    testTimeout: 120_000,
    hookTimeout: 120_000,
    // The local server must never count an install.
    env: { DATABASE_URL: "" },
  },
});
