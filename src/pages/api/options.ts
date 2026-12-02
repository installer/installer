import type { APIRoute } from "astro";
import { scriptOptions, siteOrigin } from "../../lib/instl";
import { commandsCacheControl, json } from "../../lib/server/http";

export const prerender = false;

export const GET: APIRoute = ({ url }) => json(scriptOptions(siteOrigin(url)), { headers: { "Cache-Control": commandsCacheControl } });
