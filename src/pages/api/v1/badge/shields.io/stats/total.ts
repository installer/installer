import type { APIRoute } from "astro";
import { shieldsResponse } from "../../../../../../lib/server/shields";

export const prerender = false;

export const GET: APIRoute = () => shieldsResponse(undefined, "handled installations");
