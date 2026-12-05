import type { APIRoute } from "astro";
import { llmsTxt } from "../lib/agents";
import { docLinks } from "../lib/server/docs";

export const GET: APIRoute = async () => new Response(llmsTxt(await docLinks()), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
