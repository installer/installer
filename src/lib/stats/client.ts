import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type StatsDatabase = PostgresJsDatabase<typeof schema>;

let cached: { url: string; db: StatsDatabase } | undefined;

/**
 * Returns a database handle for the pooled connection URL, reusing one small
 * pool for every request a function instance serves. PgBouncer runs in
 * transaction mode, which rules out prepared statements.
 */
export function statsDatabase(url: string): StatsDatabase {
  if (cached?.url === url) return cached.db;
  const client = postgres(url, {
    prepare: false,
    max: 2,
    idle_timeout: 20,
    connect_timeout: 10,
  });
  cached = { url, db: drizzle(client, { schema }) };
  return cached.db;
}
