import type { APIRoute } from "astro";
import { subdomainOfHost, subdomains } from "../lib/instl";
import { machineScriptResponse } from "../lib/server/script-response";

export const prerender = false;

// Scripts for every install live on their own subdomains
// (update.installer.dev/linux). On every other host a single path segment is
// no page.
export const GET: APIRoute = (context) => {
  const subdomain = subdomainOfHost(context.url.hostname);
  const action = subdomain && subdomains[subdomain].machine;
  return action ? machineScriptResponse(context, action) : context.rewrite("/404");
};
