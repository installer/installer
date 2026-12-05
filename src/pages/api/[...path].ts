import type { APIRoute } from "astro";
import { jsonError } from "../../lib/server/http";

export const prerender = false;

// Every path under /api/ without an endpoint. Without this route such a path
// reaches the repository page of the owner "api" and answers with HTML.
export const ALL: APIRoute = () => jsonError(404, "No such API endpoint.");
