import { primaryOrigin } from "./instl/hosts";

/** A page of the docs, as the agent files list it. */
export interface DocLink {
  /** Site path, such as /docs/api. */
  path: string;
  title: string;
  description: string;
}

/**
 * Source of the pattern that finds text/markdown in an Accept header. The
 * Vercel routes can only match a header against a regular expression, so the
 * q-values go unread there, and the middleware uses the same pattern to answer
 * alike. No browser lists text/markdown.
 */
export const markdownAccept = "text/markdown";

/** Whether an Accept header asks for Markdown. */
export function acceptsMarkdown(accept: string | null): boolean {
  return accept !== null && new RegExp(markdownAccept, "i").test(accept);
}

export const markdownContentType = "text/markdown; charset=utf-8";

const summary =
  "installer is a free install script generator for GitHub releases. One URL per repository returns a script that installs the latest release on Linux, macOS and Windows, checks its SHA-256 and needs no admin rights.";

const whenToUse = [
  "A user wants to install a command line tool that publishes binaries or archives as GitHub release files, and the tool has no package for their system.",
  "A maintainer wants a one-line install command for a README, without writing or hosting an install script.",
  "A CI job or container build needs a release binary on the PATH without sudo.",
  "A README needs an install count badge, or a tool needs the install counts of a repository as JSON.",
];

const whenNotToUse = [
  "The repository is private or publishes no release files: the script reads public GitHub releases.",
  "The tool has to be built from source, or ships only as a package for apt, Homebrew, npm or another package manager.",
  "The install needs root, a system service or a system-wide location: the script only writes below the user's home folder.",
];

const howToCall = `Replace \`OWNER/REPO\` with the GitHub repository. \`installer/demo\` is a harmless test project to try a command with.

\`\`\`sh
# Linux and macOS: install, or upgrade when it is already installed
curl -fsSL ${primaryOrigin}/OWNER/REPO/install.sh | sh

# Pin a release tag
curl -fsSL "${primaryOrigin}/OWNER/REPO/install.sh?version=v1.2.3" | sh

# Uninstall
curl -fsSL https://un.installer.dev/OWNER/REPO/install.sh | sh
\`\`\`

\`\`\`powershell
# Windows
irm ${primaryOrigin}/OWNER/REPO/install.ps1 | iex
\`\`\`

- Set \`CI=1\` for a run without a person at the terminal. The script then skips its one question, whether it may add the bin directory to the PATH in the shell config files.
- The script URL returns the same text for everyone. Fetch it without the pipe to read it first.
- \`GET ${primaryOrigin}/api/commands/OWNER/REPO\` returns these commands for every platform as JSON, and \`GET ${primaryOrigin}/api/stats/OWNER/REPO\` the install counts.
- Everything is free and public: no account, no API key, no sign-up. The API allows 120 requests per minute per client.
- API errors are JSON with \`error\`, \`code\` and \`hint\`.`;

const list = (items: string[]) => items.map((item) => `- ${item}`).join("\n");

const link = (title: string, path: string, description: string) => `- [${title}](${path.startsWith("/") ? primaryOrigin + path : path}): ${description}`;

const apiLinks = [
  link("OpenAPI description", "/openapi.json", "Every API endpoint in OpenAPI 3.1"),
  link("API catalog", "/.well-known/api-catalog", "Links to the API description and docs as a linkset (RFC 9727)"),
  link("Script options", "/api/options", "Script URLs, query parameters and `INSTL_*` environment variables as JSON"),
].join("\n");

const docLinks = (docs: DocLink[]) => docs.map((doc) => link(doc.title, doc.path, doc.description)).join("\n");

/**
 * /llms.txt in the llmstxt.org format: a title, a summary in a blockquote,
 * free text without headings, then sections that hold only link lists. The
 * guidance on when to use installer therefore sits above the first section.
 */
export function llmsTxt(docs: DocLink[]): string {
  return `# installer

> ${summary}

When to use installer:

${list(whenToUse)}

When not to use installer:

${list(whenNotToUse)}

How to call it: run \`curl -fsSL ${primaryOrigin}/OWNER/REPO/install.sh | sh\` on Linux and macOS, or \`irm ${primaryOrigin}/OWNER/REPO/install.ps1 | iex\` on Windows. It is free and needs no account or API key. [Agent instructions](${primaryOrigin}/index.md) has the full guidance.

## Agents

${link("Agent instructions", "/index.md", "When to use installer and how to call it, with every command")}

## API

${apiLinks}

## Docs

${docLinks(docs)}

## Optional

${link("Source code", "https://github.com/installer/installer", "The MIT licensed code of installer.dev on GitHub")}
${link("Install stats", "/stats", "The most installed and trending repositories")}
`;
}

/** The start page as Markdown, which doubles as the instructions for agents. */
export function homeMarkdown(docs: DocLink[]): string {
  return `# installer

${summary}

## When to use installer

${list(whenToUse)}

## When not to use installer

${list(whenNotToUse)}

## How to call it

${howToCall}

## API

${apiLinks}

## Docs

${docLinks(docs)}

## Source

${link("installer/installer on GitHub", "https://github.com/installer/installer", "The code of installer.dev, MIT licensed")}
${link("llms.txt", "/llms.txt", "This site for language models, in short")}
`;
}

/** The body of a 404 for a client that asked for Markdown. */
export function notFoundMarkdown(pathname: string): string {
  return `# 404: Page not found

\`${pathname.replaceAll("`", "")}\` does not exist on installer.dev.

- Repository pages live at \`${primaryOrigin}/OWNER/REPO\`.
- Install scripts live at \`${primaryOrigin}/OWNER/REPO/install.sh\` for Linux and macOS and at \`${primaryOrigin}/OWNER/REPO/install.ps1\` for Windows.
- The API lives below \`${primaryOrigin}/api/\`.

Find the right page:

- [llms.txt](${primaryOrigin}/llms.txt): What installer does, with a link to every docs page
- [Docs](${primaryOrigin}/docs)
- [OpenAPI description](${primaryOrigin}/openapi.json)
- [Sitemap](${primaryOrigin}/sitemap.xml)
`;
}

export const apiCatalogContentType = 'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"';

/** The API catalog of RFC 9727: a linkset (RFC 9264) that points at the API, its description and its docs. */
export function apiCatalog() {
  return {
    linkset: [
      {
        anchor: `${primaryOrigin}/api`,
        "service-desc": [{ href: `${primaryOrigin}/openapi.json`, type: "application/json" }],
        "service-doc": [{ href: `${primaryOrigin}/docs/api`, type: "text/html" }],
      },
    ],
  };
}

/** A route in the Vercel Build Output API configuration that rewrites a request or adds response headers. */
export interface AgentRoute {
  src: string;
  has?: { type: "header"; key: string; value: string }[];
  dest?: string;
  headers?: Record<string, string>;
  continue?: true;
}

/**
 * Vercel routes for the start page. It is a static file, so no route handler
 * sees its Accept header: a request that lists text/markdown gets /index.md
 * in its place. Both answers carry Vary: Accept, and point at the API catalog.
 */
export function agentRoutes(): AgentRoute[] {
  return [
    { src: "^/$", headers: { Vary: "Accept", Link: '</.well-known/api-catalog>; rel="api-catalog"' }, continue: true },
    { src: "^/index\\.md$", headers: { "Content-Type": markdownContentType }, continue: true },
    { src: "^/$", has: [{ type: "header", key: "accept", value: `.*${markdownAccept}.*` }], dest: "/index.md", headers: { "Content-Type": markdownContentType } },
  ];
}

/** schema.org description of installer for the start page. Each keyword also appears in the page text. */
export const softwareSchema = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "installer",
  alternateName: ["installer.dev", "instl.sh"],
  url: primaryOrigin,
  description: summary,
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Linux, macOS, Windows",
  keywords: ["install script", "GitHub releases", "one-line install"],
  isAccessibleForFree: true,
  license: "https://opensource.org/license/mit",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  sameAs: ["https://github.com/installer/installer", "https://github.com/installer"],
};
