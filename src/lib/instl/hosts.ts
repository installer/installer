/** The production host. Script subdomains exist only under it. */
export const siteHost = "instl.sh";

/** The subdomains of instl.sh that serve a script, with that script's docs page. */
export const scriptHosts = {
  uninstall: { host: "un.instl.sh", docs: "/docs/uninstall" },
  update: { host: "update.instl.sh", docs: "/docs/update" },
  remove: { host: "remove.instl.sh", docs: "/docs/remove" },
} as const;

export type HostScript = keyof typeof scriptHosts;

/** The script a request host serves by itself, such as "uninstall" for un.instl.sh. */
export function scriptOfHost(hostname: string): HostScript | undefined {
  const host = hostname.toLowerCase();
  return (Object.keys(scriptHosts) as HostScript[]).find((script) => scriptHosts[script].host === host);
}

/**
 * The origin of the site itself. A request to a script subdomain still links
 * to the docs and records receipts under https://instl.sh.
 */
export function siteOrigin(url: URL): string {
  return scriptOfHost(url.hostname) ? `https://${siteHost}` : url.origin;
}

/**
 * The subdomain origin for a script, or undefined when the origin has no
 * subdomains (local development, previews), where the path form applies.
 */
export function scriptHostOrigin(origin: string, script: HostScript): string | undefined {
  return origin === `https://${siteHost}` ? `https://${scriptHosts[script].host}` : undefined;
}

/** A route in the Vercel Build Output API configuration. */
export interface VercelRoute {
  src: string;
  has: { type: "host"; value: string }[];
  status: number;
  headers: { Location: string };
}

/**
 * Vercel routes that send every path on a script subdomain except the script
 * paths to the script's docs page. Static pages never reach the Astro
 * function, so this cannot happen in a route handler. The script paths
 * themselves fall through to the regular routes, which check the host.
 */
export function scriptHostRoutes(): VercelRoute[] {
  const scriptPath: Record<HostScript, string> = {
    uninstall: "[^/]+/[^/]+/[^/]+",
    update: "[^/]+",
    remove: "[^/]+",
  };
  return (Object.keys(scriptHosts) as HostScript[]).map((script) => ({
    src: `^/(?!${scriptPath[script]}/?$).*$`,
    has: [{ type: "host", value: scriptHosts[script].host }],
    status: 302,
    headers: { Location: `https://${siteHost}${scriptHosts[script].docs}` },
  }));
}
