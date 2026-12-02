import type { APIRoute } from "astro";
import { openApiSpec } from "../../lib/openapi";
import { commandsCacheControl, json } from "../../lib/server/http";

export const prerender = false;

export const GET: APIRoute = () => json(openApiSpec, { headers: { "Cache-Control": commandsCacheControl } });
