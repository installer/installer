<div align="center">

<p><picture><source media="(prefers-color-scheme: dark)" srcset="https://assets.mjw.dev/project/installer/banner/banner-framed-dark.png"><img src="https://assets.mjw.dev/project/installer/banner/banner-framed-light.png" alt="installer: install any GitHub release with one command" width="100%"></picture></p>

<p>
<a href="https://installer.dev/docs"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/button-docs-dark.svg"><img src="assets/button-docs-light.svg" alt="Documentation" height="40"></picture></a>&nbsp;
<a href="https://installer.dev/stats"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/button-stats-dark.svg"><img src="assets/button-stats-light.svg" alt="Install stats" height="40"></picture></a>
</p>

</div>

<br>

installer.dev serves an install script for every public GitHub repository that publishes release files. The script picks the file for the machine, checks its SHA-256 and puts the commands on PATH, without admin rights. Maintainers set up nothing.

## Install a project

Replace `OWNER/REPO` with any repository, for example `installer/demo`.

**Linux**

```sh
curl -fsSL https://installer.dev/OWNER/REPO/linux | sh
```

**macOS**

```sh
curl -fsSL https://installer.dev/OWNER/REPO/macos | sh
```

**Windows** (PowerShell)

```powershell
irm https://installer.dev/OWNER/REPO/windows | iex
```

Every URL also works on the short domain `instl.sh`. Open the URL in a browser to read the script first. [Getting started](https://installer.dev/docs) covers pinned versions, verbose output and uninstalling.

## What the script does

- Asks GitHub for the release from your machine. The installer.dev server never calls GitHub and never sees your token.
- Picks the file that fits the OS, the CPU and the C library, with Rosetta 2 and x64 emulation as fallbacks.
- Verifies the download against GitHub's SHA-256 digest or the release's checksum file.
- Installs into `~/.local` or `%LOCALAPPDATA%`, and asks before it edits a shell file or the user PATH.
- Upgrades in place on the next run, and `update.installer.dev` upgrades every install at once. The same command on `un.installer.dev` removes it again.

[How it works](https://installer.dev/docs/how-it-works) walks through every step.

## For maintainers

A release with one file per platform is enough, and GoReleaser and cargo-dist layouts work as they are. Your repository's page, `https://installer.dev/OWNER/REPO`, has a README section and a badge to copy. [Make your releases installable](https://installer.dev/docs/maintainers) lists the file names the script recognizes.

## Development

The site is an Astro app on Vercel. The scripts are generated in `src/lib/instl/` from the POSIX `sh` and PowerShell templates in `src/lib/instl/templates/`, and install counts live in Postgres. [AGENTS.md](AGENTS.md) describes the layout and the rules.

```sh
pnpm install
task dev       # http://localhost:4321
task check     # typecheck, tests, build
task test:e2e  # install cycle on a clean container, needs Docker
```

The tests run every script through `shellcheck`, `dash`, `bash` and `zsh` when they are installed, and the Windows tests need `pwsh` on PATH or in `PWSH`.

## License

[MIT](LICENSE)
