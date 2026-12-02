import { defineConfig } from "vitest/config";

export default defineConfig({
  // A fixed version keeps the script snapshots stable across commits.
  define: { __INSTL_VERSION__: JSON.stringify("0000000 - 2000-01-01-000000") },
  test: {
    include: ["test/**/*.test.ts"],
    testTimeout: 30_000,
  },
});
