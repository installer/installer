import type { APIRoute } from "astro";
import { homeMarkdown, markdownContentType } from "../lib/agents";
import { docLinks } from "../lib/server/docs";

// The start page for clients that ask for Markdown. In production a Vercel
// route serves this file at / (agentRoutes in src/lib/agents.ts).
export const GET: APIRoute = async () => new Response(homeMarkdown(await docLinks()), { headers: { "Content-Type": markdownContentType } });
