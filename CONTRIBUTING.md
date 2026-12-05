# Contributing

Thanks for helping. installer.dev is small, and most of it is two shell templates that run on other people's machines, which is where most of the rules below come from.

## Before you start

- For a bug or a failed install, open an issue with the output of the `/verbose` script. The [issue form](https://github.com/installer/installer/issues/new/choose) asks for it.
- For a small fix such as a typo, a broken link or an obvious bug, send the pull request directly.
- For anything bigger, such as a new option, a new route or a change to how the script picks a file, open a feature request first. It gets the `proposal` label, and once it is `proposal-accepted` the pull request has a good chance of landing. A pull request for a design nobody agreed on often gets closed, however good the code is.
- For a security problem, don't open an issue. [SECURITY.md](https://github.com/installer/.github/blob/main/SECURITY.md) explains how to report it privately.

## Setup

You need Node.js 24 or newer, [pnpm](https://pnpm.io), [Task](https://taskfile.dev) and Docker.

```sh
pnpm install
cp .env.example .env.local
task dev       # starts Postgres on port 54320, migrates it and serves http://localhost:4321
task db:seed   # fills the local Postgres with mock installs for the stats pages
task db:down   # stops Postgres, add -- --volumes to delete the data
```

`DATABASE_URL` only feeds the install counts and the stats, and the dev server never counts installs. Without Docker, `pnpm dev` runs the site without a database.

A change to `src/lib/stats/schema.ts` needs a migration from `task db:generate -- <name>`. `task db:migrate` applies it to the local Postgres, and the production deploy applies it to production, so it must also work with the code that is live before the deploy: add columns and tables first, and drop or rename them in a later pull request.

Test a script subdomain locally through the `Host` header:

```sh
curl -H "Host: update.installer.dev" localhost:4321/linux
```

## Where things are

- `src/lib/instl/` generates the scripts. It is plain TypeScript without framework imports, and `generateScript()` returns the script text.
- `src/lib/instl/templates/` holds the templates as real `.sh` and `.ps1` files. Most changes to what users see on their terminal happen here.
- `src/lib/instl/response.ts` builds the script response for both the production function and the dev server.
- `src/pages/` holds the Astro routes and `src/content/docs/` the documentation at [installer.dev/docs](https://installer.dev/docs).
- `src/lib/agents.ts` holds what agents read: `/llms.txt`, the Markdown start page and the API catalog. The start page answers `Accept: text/markdown` only on Vercel, through a route in the build output.
- `test/` mirrors `src/`, and `test/instl/__snapshots__/` holds the generated scripts.

[AGENTS.md](AGENTS.md) has the full architecture notes.

## Rules for the scripts

The generated scripts run on machines we have never seen, often piped straight into a shell:

- The Unix script is POSIX `sh`. It must run under `bash`, `dash`, `zsh` and busybox `ash`, and pass `shellcheck -s sh`.
- The Windows script runs on Windows PowerShell 5.1 and on PowerShell 7.
- Neither script asks for `sudo` or admin rights. They install into the user's own directories.
- The scripts talk only to `api.github.com` and GitHub's download host. They send no telemetry.
- Verbose output must stay safe to paste into a public issue. Print diagnostics through `ui_debug` or `Write-InstlDebug`, which hide the home folder.

## The public contract

Script URLs sit in READMEs all over GitHub. These must keep working exactly as they do:

- the script paths, such as `/{owner}/{repo}/install.sh`, `/verbose` and the `update.`, `un.`, `uninstall.` and `remove.` subdomains
- the query parameters, such as `?version=`
- the `INSTL_*` environment variables
- the legacy routes under `src/pages/api/v1/`

A change that breaks one of them needs a very good reason, and the pull request has to say so up front.

## Checks

Run these before you push:

```sh
task check         # typecheck, tests and build
task test:update   # after an intended template change, then review the snapshot diff
task test:e2e      # after a template or route change, needs Docker
task bench         # when a template change could make installs slower
```

The tests run every script through `shellcheck`, `dash`, `bash` and `zsh` when they are installed. The PowerShell tests need `pwsh` on PATH or in `PWSH`. CI runs the full install cycle on Linux, macOS and Windows for every pull request.

## Pull requests

- Keep one change per pull request.
- Add tests for behavior you change. The suite has examples for templates, routes and the API.
- Update the docs in `src/content/docs/` when users or maintainers would notice the change.
- Commit messages are one plain sentence that says what changed and why. `git log` shows the style.

## AI-assisted contributions

Using AI tools is fine. You are responsible for every line you submit: you have read it, you understand it, and you ran the checks. A pull request whose author can't explain their own change in review gets closed.

## Code of conduct

Everyone taking part follows the [Code of Conduct](https://github.com/installer/.github/blob/main/CODE_OF_CONDUCT.md). Report a violation to [contact@installer.dev](mailto:contact@installer.dev).
