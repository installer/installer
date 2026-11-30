import type { APIRoute } from "astro";
import { scriptResponse } from "../../../../lib/server/script-response";

export const prerender = false;

export const GET: APIRoute = (context) => scriptResponse(context, { action: "install", verbose: true });
