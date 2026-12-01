/** The site's own domain. Pages, docs and the generated scripts use it. */
export const primaryDomain = "installer.dev";

/** The short domain. It serves the same scripts and redirects its pages to the primary domain. */
export const shortDomain = "instl.sh";

/** The domains people can run scripts from, primary first. */
export const domains = [primaryDomain, shortDomain] as const;

export type Domain = (typeof domains)[number];

/** The origin of the production site. */
export const primaryOrigin = `https://${primaryDomain}`;

/**
 * The script subdomains. Each serves a repository script at /OWNER/REPO/PLATFORM,
 * a script for every install at /PLATFORM, or both. `remove` and `un` keep
 * working but are not documented: `uninstall` serves both of their scripts.
 */
export const subdomains = {
  uninstall: { repo: "uninstall", machine: "remove", docs: "/docs/uninstall", only: undefined },
  update: { repo: undefined, machine: "update", docs: "/docs/update", only: undefined },
  remove: { repo: undefined, machine: "remove", docs: "/docs/uninstall", only: undefined },
  un: { repo: "uninstall", machine: undefined, docs: "/docs/uninstall", only: shortDomain },
} as const satisfies Record<string, { repo: "uninstall" | undefined; machine: "update" | "remove" | undefined; docs: string; only: Domain | undefined }>;

export type Subdomain = keyof typeof subdomains;

export interface ParsedHost {
  domain: Domain;
  subdomain?: Subdomain;
}

/** Splits a production host into its domain and script subdomain; undefined for any other host. */
export function parseHost(hostname: string): ParsedHost | undefined {
  const host = hostname.toLowerCase();
  for (const domain of domains) {
    if (host === domain || host === `www.${domain}`) return { domain };
    if (!host.endsWith(`.${domain}`)) continue;
    const label = host.slice(0, -domain.length - 1);
    if (label in subdomains) {
      const subdomain = label as Subdomain;
      const only = subdomains[subdomain].only;
      if (!only || only === domain) return { domain, subdomain };
    }
  }
  return undefined;
}

/** The script subdomain of a request host, such as "update" for update.instl.sh. */
export function subdomainOfHost(hostname: string): Subdomain | undefined {
  return parseHost(hostname)?.subdomain;
}

/**
 * The origin of the site itself. Every production host links to the docs and
 * records receipts under https://installer.dev.
 */
export function siteOrigin(url: URL): string {
  return parseHost(url.hostname) ? primaryOrigin : url.origin;
}

/** The domain of a production origin such as https://instl.sh, or undefined for any other origin. */
export function domainOfOrigin(origin: string): Domain | undefined {
  return domains.find((domain) => origin === `https://${domain}`);
}

/**
 * The subdomain origin for a script, or undefined when the origin has no
 * subdomains (local development, previews), where the path form applies.
 */
export function subdomainOrigin(origin: string, subdomain: Subdomain): string | undefined {
  const domain = domainOfOrigin(origin);
  return domain ? `https://${subdomain}.${domain}` : undefined;
}

/** A route in the Vercel Build Output API configuration. */
export interface VercelRoute {
  src: string;
  has: { type: "host"; value: string }[];
  status: number;
  headers: { Location: string };
}

const repoScriptPath = "[^/]+/[^/]+/[^/]+";
const machineScriptPath = "[^/]+";

/** Paths the short domain answers itself: scripts, badges and the API. */
const shortDomainPaths = [`${repoScriptPath}(?:/(?:verbose|uninstall))?/?$`, "[^/]+/[^/]+/badge\\.svg$", "badge\\.svg$", "api/"];

/**
 * Vercel routes for every host beyond the primary domain. Static pages never
 * reach the Astro function, so these redirects cannot live in a route
 * handler. The paths they let through reach the regular routes, which check
 * the host.
 *
 * - A script subdomain sends every path that is not a script to its docs page.
 * - The short domain moves every page to the primary domain for good, and
 *   answers scripts, badges and the API itself.
 */
export function hostRoutes(): VercelRoute[] {
  const scriptRoutes = domains.flatMap((domain) =>
    (Object.keys(subdomains) as Subdomain[])
      .filter((subdomain) => parseHost(`${subdomain}.${domain}`))
      .map((subdomain): VercelRoute => {
        const { repo, machine, docs } = subdomains[subdomain];
        const paths = [repo && repoScriptPath, machine && machineScriptPath].filter(Boolean).join("|");
        return {
          src: `^/(?!(?:${paths})/?$).*$`,
          has: [{ type: "host", value: `${subdomain}.${domain}` }],
          status: 302,
          headers: { Location: `${primaryOrigin}${docs}` },
        };
      }),
  );
  const pageRoutes = [shortDomain, `www.${shortDomain}`].map(
    (host): VercelRoute => ({
      src: `^/(?!${shortDomainPaths.map((path) => `(?:${path})`).join("|")})(.*)$`,
      has: [{ type: "host", value: host }],
      status: 301,
      headers: { Location: `${primaryOrigin}/$1` },
    }),
  );
  return [...scriptRoutes, ...pageRoutes];
}
