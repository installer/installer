import type { APIRoute } from "astro";
import { badgeResponse } from "../lib/server/badge";

export const prerender = false;

export const GET: APIRoute = ({ url }) => badgeResponse(undefined, url);
