import type { APIRoute } from "astro";
import { badgeLabel, badgeResponse } from "../../../lib/server/badge";
import { repoParams } from "../../../lib/server/http";

export const prerender = false;

export const GET: APIRoute = ({ params, url }) => {
  const target = repoParams(params);
  if (!target) return new Response("Not found", { status: 404 });
  return badgeResponse(target, badgeLabel(url, "installs"));
};
