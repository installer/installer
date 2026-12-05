# installer

Install script generator for GitHub releases, served at **installer.dev**, with **instl.sh** as the short domain. `curl -fsSL https://installer.dev/{owner}/{repo}/linux | sh` and `irm https://installer.dev/{owner}/{repo}/windows | iex` return a generated script that installs the latest release on the user's machine. instl.sh serves the same scripts, badges and API, and moves its pages to installer.dev with a 301.

The script URLs are a public contract embedded in READMEs across GitHub. A change to a script path, its query parameters, its `INSTL_*` environment variables or the legacy routes in `src/pages/api/v1/` breaks other people's installs.

[CONTRIBUTING.md](CONTRIBUTING.md) is the human-facing version of these notes, with setup, the public contract and the pull request rules. Keep the two in sync.

## Commands

`task --list` shows everything. The ones every change needs:

- `task dev`: Astro dev server on http://localhost:4321. Starts the local Postgres from `compose.yaml` and migrates it first, so it needs Docker; `pnpm dev` runs the site alone.
- `task check`: typecheck, tests and `astro build`. Run it before every commit.
- `task test:e2e`: the full install cycle of `installer/demo` (install, `update.`, `un.` for the repository, `un.` for everything) through the one-liners, on a clean Alpine container with busybox `sh`, against GitHub. The scripts come from the working tree through a local server. Run it after a template or route change; `task test:e2e:prod` runs it against installer.dev. CI runs it on Linux, macOS and Windows.
- `task test:update`: refresh the script snapshots after an intended template change, then review the diff.
- `task bench`: times installs with the Unix script of the working tree against `HEAD`, offline by default. Run it after `task test:update` when a template change could cost time.
- `task db:seed`: starts the local Postgres from `compose.yaml` on port 54320 (`task db:up`), applies the migrations (`task db:migrate`) and replaces its installs with deterministic mock data from `scripts/seed-dev-db.sh`. `task db:down` stops it.

## Stack

Astro (SSR on Vercel via `@astrojs/vercel`, Astro function in `fra1`), TypeScript strict, Tailwind CSS 4, React only for islands, Vitest, pnpm. Postgres through Drizzle ORM and postgres.js.

## Architecture

- `src/lib/instl/`: script generation as pure TypeScript with zero framework imports. `generateScript({ owner, repo, platform, ... })` returns the script text. Templates are real `.sh` / `.ps1` files in `src/lib/instl/templates/`. The generated scripts call the GitHub API on the user's machine; the server never calls GitHub.
- `src/lib/instl/hosts.ts`: the domains and script subdomains (`update.`, `un.`, plus the undocumented `uninstall.` and `remove.`). Routes pick the script by request host. `src/integrations/script-hosts.ts` writes the host redirects into the Vercel output, because static pages never reach a route handler. Test a subdomain locally with `curl -H "Host: update.installer.dev" localhost:4321/linux`.
- `src/functions/script.ts`: the `/{owner}/{repo}/{platform}` script routes in production, as a Vercel function without Astro that runs in five regions. `src/integrations/script-function.ts` bundles it and moves the routes to it. The Astro routes in `src/pages/[owner]/[repo]/` serve the same scripts in development; both build the response in `src/lib/instl/response.ts`, so change script responses there.
- Rate limits live in the Vercel Firewall of the project, not in this repo: the custom rule "Public API rate limit" allows 120 requests per 60s per IP and JA4 on every path under `/api/` except `/api/v1/`, then answers `429`, so a new endpoint there is limited without a change. The legacy `/api/v1/*` routes and the badges stay unlimited, because GitHub's image proxy and shields.io fetch them from a few shared IPs. Change the rule with `vercel firewall rules` and keep the API docs in `src/content/docs/api.mdx` in sync.
- `src/lib/agents.ts`: what agents read. `/llms.txt` (llmstxt.org format: only link lists below an `##` heading), the Markdown start page `/index.md`, the API catalog at `/.well-known/api-catalog` and the JSON-LD of the start page. A request for `/` with `Accept: text/markdown` gets `/index.md` through a Vercel route that `src/integrations/script-hosts.ts` writes, so it only negotiates on Vercel, not on the dev server. `src/middleware.ts` answers every HTML 404 in Markdown for the same header. Every path under `/api/` answers errors as JSON through `jsonError` in `src/lib/server/http.ts`; `src/pages/api/[...path].ts` catches paths without an endpoint.
- `src/lib/stats/`: Drizzle schema, queries and `countInstall()`.
- `src/pages/`: thin Astro routes that call those modules. Static routes win over the dynamic `[owner]/[repo]` routes; keep it that way when adding pages.

## Rules

- Generated scripts run on other people's work machines. The Unix script is POSIX `sh` (it must also run under `bash`, `dash` and busybox `ash`) and passes `shellcheck -s sh`; the Windows script runs on Windows PowerShell 5.1 and PowerShell 7. Never require sudo or admin rights.
- Users paste `/verbose` output into public issues. Print diagnostics only through `ui_debug` / `Write-InstlDebug`, which redact the home folder, never with a raw `printf` or `Write-Host`.
- Install counting runs in `waitUntil` after the response is built. A database error never changes the script response.
- Store only `owner/repo` (lowercased), platform, day and a count. No IPs, no user agents.
- Postgres sits behind PgBouncer in transaction mode: keep `prepare: false` and a small pool. `DATABASE_URL` (pooled) is the only connection source at runtime; migrations use `DATABASE_URL_UNPOOLED`.
- Production deploys apply pending migrations: the `buildCommand` in `vercel.json` runs `drizzle-kit migrate` after `astro build` when `VERCEL_ENV` is `production`, and a failed migration fails the deploy. Preview builds never migrate, although they see the same database URLs. The migration runs while the previous deployment still serves traffic, so a migration has to work with the code that is live: add first, and drop or rename in a later deploy. Development never touches the production database: `.env.example` points `DATABASE_URL` at the local Postgres, and `task db:migrate` and `task db:seed` only reach that container. The dev server reads `DATABASE_URL` from `.env.local` and never counts installs.
- Brand name in prose is "installer", and scripts print the domain `installer.dev`. On users' machines the identifier is `instl`: `INSTL_*` env vars, `instl` directories, `.instl-receipt`. The rc marker is `# added by installer.dev`; older installs wrote `# added by instl.sh`, and the scripts recognize both.
