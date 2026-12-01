import type { APIRoute } from "astro";
import { scriptOfHost } from "../lib/instl";
import { machineScriptResponse } from "../lib/server/script-response";

export const prerender = false;

// Machine-wide scripts live on their own subdomains (update.instl.sh/linux).
// On every other host a single path segment is no page.
export const GET: APIRoute = (context) => {
  const script = scriptOfHost(context.url.hostname);
  return script === "update" || script === "remove" ? machineScriptResponse(context, script) : context.rewrite("/404");
};
