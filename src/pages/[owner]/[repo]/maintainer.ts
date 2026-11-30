import type { APIRoute } from "astro";
import { repoParams } from "../../../lib/server/http";

export const prerender = false;

// The maintainer page is now a section of the repository page.
export const GET: APIRoute = ({ params, redirect }) => {
  const target = repoParams(params);
  if (!target) return new Response("Not found", { status: 404 });
  return redirect(`/${target.owner}/${target.repo}#readme`, 301);
};
