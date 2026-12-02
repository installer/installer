import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const docs = defineCollection({
  loader: glob({ pattern: "**/*.mdx", base: "./src/content/docs" }),
  schema: z.object({
    title: z.string(),
    /** Shorter name for the sidebar, when the title reads too long there. */
    sidebarTitle: z.string().optional(),
    description: z.string(),
    /** Position in the sidebar. */
    order: z.number(),
    /** Sidebar group. */
    section: z.enum(["Using installer", "For maintainers", "Release tools", "API", "Reference"]),
  }),
});

export const collections = { docs };
