import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { primaryOrigin } from "../lib/instl/hosts";
import { getStatsDatabase } from "../lib/server/stats";
import { getListedRepos } from "../lib/stats";

export const prerender = false;

const site = primaryOrigin;

function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/** Static pages, the docs, and every repository past the listing threshold. */
export const GET: APIRoute = async () => {
  const docs = await getCollection("docs");
  const paths = ["/", "/stats", ...docs.map((doc) => (doc.id === "index" ? "/docs" : `/docs/${doc.id}`))];
  const db = getStatsDatabase();
  if (db) {
    try {
      paths.push(...(await getListedRepos(db)).map((repo) => `/${repo}`));
    } catch (error) {
      console.error("instl: sitemap could not list repositories", error);
    }
  }
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...paths.map((path) => `  <url><loc>${escapeXml(site + path)}</loc></url>`),
    "</urlset>",
    "",
  ].join("\n");
  return new Response(body, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" },
  });
};
