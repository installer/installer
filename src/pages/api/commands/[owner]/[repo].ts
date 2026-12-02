import type { APIRoute } from "astro";
import { isValidVersion, repoCommands, siteOrigin } from "../../../../lib/instl";
import { commandsCacheControl, json, jsonError, repoParams } from "../../../../lib/server/http";

export const prerender = false;

export const GET: APIRoute = ({ params, url }) => {
  const target = repoParams(params);
  if (!target) return jsonError(404, "Not a valid GitHub repository name.");
  const version = url.searchParams.get("version") || undefined;
  if (version !== undefined && !isValidVersion(version)) return jsonError(400, "Not a valid release tag.");
  return json(repoCommands(target.owner, target.repo, { origin: siteOrigin(url), version }), { headers: { "Cache-Control": commandsCacheControl } });
};
