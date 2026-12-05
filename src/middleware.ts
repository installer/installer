import { defineMiddleware } from "astro:middleware";
import { acceptsMarkdown, markdownContentType, notFoundMarkdown } from "./lib/agents";

/**
 * Answers an HTML 404 in Markdown when the Accept header asks for it. A route
 * that rewrites to /404 passes through here twice, hence the check before
 * Vary is set. The start page negotiates in a Vercel route (agentRoutes in
 * src/lib/agents.ts): it is a static file and never reaches the middleware.
 */
export const onRequest = defineMiddleware(async (context, next) => {
  const response = await next();
  if (context.isPrerendered || response.status !== 404 || !response.headers.get("content-type")?.startsWith("text/html")) return response;
  if (!acceptsMarkdown(context.request.headers.get("accept"))) {
    if (!response.headers.get("Vary")?.includes("Accept")) response.headers.append("Vary", "Accept");
    return response;
  }
  return new Response(notFoundMarkdown(context.originPathname), { status: 404, headers: { "Content-Type": markdownContentType, Vary: "Accept", "Cache-Control": "no-store" } });
});
