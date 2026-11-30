import { date, index, integer, pgTable, primaryKey, text } from "drizzle-orm/pg-core";

/**
 * Daily install counts per repository and platform. `repo` is the lowercased
 * "owner/repo"; `day` is the UTC date of the request. Nothing else about a
 * request is stored.
 */
export const installs = pgTable(
  "installs",
  {
    repo: text("repo").notNull(),
    platform: text("platform").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.repo, table.platform, table.day] }),
    // Site-wide charts read recent days across all repositories.
    index("installs_day_idx").on(table.day),
  ],
);
