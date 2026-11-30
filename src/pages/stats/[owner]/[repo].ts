import type { APIRoute } from "astro";
import { repoParams } from "../../../lib/server/http";

export const prerender = false;

// Repository stats moved from /stats/{owner}/{repo} to /{owner}/{repo}.
export const GET: APIRoute = ({ params, redirect }) => {
  const target = repoParams(params);
  if (!target) return new Response("Not found", { status: 404 });
  return redirect(`/${target.owner}/${target.repo}`, 301);
};
