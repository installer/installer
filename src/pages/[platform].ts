import type { APIRoute } from "astro";
import { machineScriptResponse } from "../lib/instl/response";

export const prerender = false;

// Scripts for every install live on their own subdomains
// (update.installer.dev/install.sh). On every other host a single path segment is
// no page.
export const GET: APIRoute = (context) => machineScriptResponse(context.url, context.params.platform) ?? context.rewrite("/404");
