import { defineConfig } from "drizzle-kit";

// Migrations run over the direct connection; PgBouncer's transaction mode
// does not support the session state they need.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/stats/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL_UNPOOLED ?? "" },
  strict: true,
  verbose: true,
});
