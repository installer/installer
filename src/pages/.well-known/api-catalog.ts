import type { APIRoute } from "astro";
import { apiCatalog, apiCatalogContentType } from "../../lib/agents";
import { commandsCacheControl } from "../../lib/server/http";

// Rendered on demand: a static file without an extension would get no content type.
export const prerender = false;

const headers = { "Content-Type": apiCatalogContentType, "Cache-Control": commandsCacheControl, "Access-Control-Allow-Origin": "*" };

export const GET: APIRoute = () => new Response(JSON.stringify(apiCatalog(), null, 2) + "\n", { headers });

/** RFC 9727 asks for HEAD with a Link header that names the catalog. */
export const HEAD: APIRoute = () => new Response(null, { headers: { ...headers, Link: '</.well-known/api-catalog>; rel="api-catalog"' } });
