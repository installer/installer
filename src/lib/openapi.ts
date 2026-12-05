import { domains, platforms, scriptPlatforms } from "./instl";
import { historyDays, listingThreshold, trendingDays } from "./stats";

declare const __INSTL_VERSION__: string;

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const count = { type: "integer", minimum: 0 } as const;
const jsonContent = (schema: object) => ({ "application/json": { schema } });

const ownerParameter = {
  name: "owner",
  in: "path",
  required: true,
  description: "GitHub user or organization, as in github.com/{owner}.",
  schema: { type: "string", pattern: "^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$" },
  example: "installer",
};

const repoParameter = {
  name: "repo",
  in: "path",
  required: true,
  description: "Repository name, as in github.com/{owner}/{repo}.",
  schema: { type: "string", pattern: "^[A-Za-z0-9._-]{1,100}$" },
  example: "demo",
};

const rateLimited = {
  "429": { description: "Too many requests from one client. Wait for the minute to pass.", content: jsonContent(ref("Error")) },
};
const notFound = { "404": { description: "Not a name GitHub would accept.", content: jsonContent(ref("Error")) } };
const unavailable = { "503": { description: "The stats database is unreachable. Send the request again later.", content: jsonContent(ref("Error")) } };

const ranking = {
  type: "array",
  description: `Up to 50 repositories with at least ${listingThreshold} installs, most installed first.`,
  items: ref("RepositoryInstalls"),
};

/**
 * The OpenAPI 3.1 description of the public API, served at /openapi.json and /api/openapi.json.
 * The legacy /api/v1 routes are left out: new integrations use these.
 */
export const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: "installer API",
    version: __INSTL_VERSION__,
    description: "Read install counts and install commands of GitHub releases installed through installer.dev. Public and read only, no key needed.",
    license: { name: "MIT", identifier: "MIT" },
  },
  externalDocs: { url: "https://installer.dev/docs/api" },
  servers: domains.map((domain) => ({ url: `https://${domain}` })),
  // Every endpoint is public.
  security: [],
  tags: [
    { name: "stats", description: "Install counts" },
    { name: "commands", description: "Install commands and script options" },
  ],
  paths: {
    "/api/stats/{owner}/{repo}": {
      get: {
        operationId: "getRepositoryStats",
        tags: ["stats"],
        summary: "Install counts of one repository",
        parameters: [ownerParameter, repoParameter],
        responses: { "200": { description: "The install counts. A repository without installs returns zero counts.", content: jsonContent(ref("RepositoryStats")) }, ...notFound, ...rateLimited, ...unavailable },
      },
    },
    "/api/stats/{owner}": {
      get: {
        operationId: "getOwnerStats",
        tags: ["stats"],
        summary: "Install counts across every repository of one owner",
        parameters: [ownerParameter],
        responses: { "200": { description: "The install counts.", content: jsonContent(ref("OwnerStats")) }, ...notFound, ...rateLimited, ...unavailable },
      },
    },
    "/api/stats": {
      get: {
        operationId: "getSiteStats",
        tags: ["stats"],
        summary: "Install counts across every repository",
        responses: { "200": { description: "The install counts.", content: jsonContent(ref("SiteStats")) }, ...rateLimited, ...unavailable },
      },
    },
    "/api/trending": {
      get: {
        operationId: "getTrending",
        tags: ["stats"],
        summary: `Repositories whose installs grew the most in the last ${trendingDays} days`,
        responses: { "200": { description: "The trending repositories.", content: jsonContent(ref("Trending")) }, ...rateLimited, ...unavailable },
      },
    },
    "/api/commands/{owner}/{repo}": {
      get: {
        operationId: "getCommands",
        tags: ["commands"],
        summary: "Install and uninstall commands of one repository, for every platform",
        parameters: [
          ownerParameter,
          repoParameter,
          { name: "version", in: "query", required: false, description: "Release tag the install commands pin. Latest release when missing.", schema: { type: "string", pattern: "^[A-Za-z0-9._+/-]{1,128}$" } },
        ],
        responses: {
          "200": { description: "The commands.", content: jsonContent(ref("RepositoryCommands")) },
          "400": { description: "Not a valid release tag.", content: jsonContent(ref("Error")) },
          ...notFound,
          ...rateLimited,
        },
      },
    },
    "/api/options": {
      get: {
        operationId: "getOptions",
        tags: ["commands"],
        summary: "Script URLs, query parameters and environment variables of the install scripts",
        responses: { "200": { description: "The options.", content: jsonContent(ref("ScriptOptions")) }, ...rateLimited },
      },
    },
  },
  components: {
    schemas: {
      Error: {
        type: "object",
        required: ["error", "code", "hint", "docs"],
        properties: {
          error: { type: "string", description: "What went wrong, for a person." },
          code: { type: "string", enum: ["bad_request", "not_found", "unavailable"], description: "Stable name of the error, for programs." },
          hint: { type: "string", description: "How to get a working request." },
          docs: { type: "string", format: "uri", description: "The docs on errors." },
        },
      },
      Platform: { type: "string", enum: [...platforms] },
      PlatformCounts: {
        type: "object",
        description: "unix counts installs through install.sh, which serves Linux and macOS alike. linux, macos and windows count the URLs that name them.",
        required: [...scriptPlatforms],
        properties: Object.fromEntries(scriptPlatforms.map((platform) => [platform, count])),
      },
      PeriodCounts: {
        type: "object",
        required: ["installs", "platforms"],
        properties: { installs: count, platforms: ref("PlatformCounts") },
      },
      RecentCounts: {
        type: "object",
        description: "Installs of the last 7 and the last 30 days, both including today.",
        required: ["week", "month"],
        properties: { week: ref("PeriodCounts"), month: ref("PeriodCounts") },
      },
      DailyInstalls: {
        type: "object",
        required: ["date", "installs"],
        properties: { date: { type: "string", format: "date" }, installs: count },
      },
      Daily: { type: "array", description: `One entry per day, oldest first, ending today. Days without installs count 0.`, items: ref("DailyInstalls") },
      RepositoryInstalls: {
        type: "object",
        required: ["repository", "installs"],
        properties: { repository: { type: "string", description: "Lowercased {owner}/{repo}." }, installs: count },
      },
      RepositoryStats: {
        type: "object",
        required: ["repository", "total", "platforms", "recent", "daily"],
        properties: {
          repository: { type: "string", description: "Lowercased {owner}/{repo}." },
          total: count,
          platforms: ref("PlatformCounts"),
          recent: ref("RecentCounts"),
          daily: { ...ref("Daily"), description: `The last ${historyDays} days.` },
        },
      },
      OwnerStats: {
        type: "object",
        required: ["owner", "total", "platforms", "recent", "repositories", "top", "daily"],
        properties: {
          owner: { type: "string", description: "Lowercased {owner}." },
          total: count,
          platforms: ref("PlatformCounts"),
          recent: ref("RecentCounts"),
          repositories: { ...count, description: "Repositories of the owner with at least one install." },
          top: ranking,
          daily: { ...ref("Daily"), description: `The last ${historyDays} days.` },
        },
      },
      SiteStats: {
        type: "object",
        required: ["total", "platforms", "recent", "repositories", "top", "daily"],
        properties: {
          total: count,
          platforms: ref("PlatformCounts"),
          recent: ref("RecentCounts"),
          repositories: { ...count, description: "Repositories with at least one install." },
          top: ranking,
          daily: { ...ref("Daily"), description: `The last ${historyDays} days.` },
        },
      },
      Trending: {
        type: "object",
        required: ["days", "trending"],
        properties: {
          days: { ...count, description: "Length of each of the two compared periods." },
          trending: {
            type: "array",
            description: "Up to 10 repositories, the fastest growing first.",
            items: {
              type: "object",
              required: ["repository", "installs", "previousInstalls", "daily"],
              properties: {
                repository: { type: "string", description: "Lowercased {owner}/{repo}." },
                installs: { ...count, description: "Installs in the last `days` days, including today." },
                previousInstalls: { ...count, description: "Installs in the `days` days before." },
                daily: { ...ref("Daily"), description: "Both periods, oldest first." },
              },
            },
          },
        },
      },
      ScriptCommand: {
        type: "object",
        required: ["command", "url"],
        properties: { command: { type: "string", description: "The one-liner to run." }, url: { type: "string", format: "uri", description: "The script URL the command fetches." } },
      },
      PlatformCommands: {
        type: "object",
        description: "Linux and macOS share the install.sh command.",
        required: [...platforms],
        properties: Object.fromEntries(platforms.map((platform) => [platform, ref("ScriptCommand")])),
      },
      RepositoryCommands: {
        type: "object",
        required: ["repository", "version", "install", "uninstall"],
        properties: {
          repository: { type: "string", description: "{owner}/{repo}, as requested." },
          version: { type: ["string", "null"], description: "The pinned release tag, or null for the latest release." },
          install: ref("PlatformCommands"),
          uninstall: ref("PlatformCommands"),
        },
      },
      EnvironmentVariable: {
        type: "object",
        required: ["name", "default", "values", "platforms", "description"],
        properties: {
          name: { type: "string" },
          default: { type: ["string", "null"], description: "The value the scripts use when the variable is unset, or null when there is none or it depends on the machine." },
          values: { type: ["array", "null"], items: { type: "string" }, description: "The accepted values, or null for free text." },
          platforms: { type: "array", items: ref("Platform") },
          description: { type: "string" },
        },
      },
      QueryParameter: {
        type: "object",
        required: ["name", "default", "description"],
        properties: { name: { type: "string" }, default: { type: ["string", "null"] }, description: { type: "string" } },
      },
      ScriptOptions: {
        type: "object",
        required: ["domains", "platforms", "scriptFiles", "scripts", "parameters", "environment"],
        properties: {
          domains: { type: "array", items: { type: "string" } },
          platforms: { type: "array", items: ref("Platform") },
          scriptFiles: {
            type: "object",
            description: "The script file of each platform, the value for {script}.",
            required: [...platforms],
            properties: Object.fromEntries(platforms.map((platform) => [platform, { type: "string", enum: ["install.sh", "install.ps1"] }])),
          },
          scripts: {
            type: "object",
            description: "URL templates with {owner}, {repo} and {script} to fill in.",
            required: ["install", "installVerbose", "uninstall", "update", "remove"],
            properties: Object.fromEntries(["install", "installVerbose", "uninstall", "update", "remove"].map((name) => [name, { type: "string" }])),
          },
          parameters: { type: "array", items: ref("QueryParameter") },
          environment: { type: "array", items: ref("EnvironmentVariable") },
        },
      },
    },
  },
};
