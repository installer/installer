import type { APIRoute } from "astro";
import { repoParams } from "../../../../../../../lib/server/http";
import { shieldsResponse } from "../../../../../../../lib/server/shields";

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
  const target = repoParams(params);
  if (!target) return new Response("Not found", { status: 404 });
  return shieldsResponse(target, "installations");
};
