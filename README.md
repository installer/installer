<div align="center">

<p><picture><source media="(prefers-color-scheme: dark)" srcset="https://assets.mjw.dev/project/installer/banner/banner-framed-dark.png"><img src="https://assets.mjw.dev/project/installer/banner/banner-framed-light.png" alt="installer: install any GitHub release with one command" width="100%"></picture></p>

<p>
<a href="https://installer.dev/docs"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/button-docs-dark.svg"><img src="assets/button-docs-light.svg" alt="Documentation" height="40"></picture></a>&nbsp;
<a href="https://installer.dev/stats"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/button-stats-dark.svg"><img src="assets/button-stats-light.svg" alt="Install stats" height="40"></picture></a>
</p>

</div>

<br>

installer.dev gives every GitHub release a one-line install for macOS, Linux and Windows. It reads the release you already publish, so you write no install script and add no config file. Your users paste one line, and the script picks the file for their machine, checks its SHA-256 and puts the commands on PATH, without admin rights.

## Add it to your README

Replace `YOUR/REPO` with your repository and paste the section into your README:

````markdown
## Install

**macOS & Linux**

```sh
curl -fsSL https://installer.dev/YOUR/REPO/install.sh | sh
```

**Windows** (PowerShell)

```powershell
irm https://installer.dev/YOUR/REPO/install.ps1 | iex
```
````

A release with one archive or binary per platform is enough, and GoReleaser and cargo-dist layouts work as they are. Your repository's page, `https://installer.dev/YOUR/REPO`, has this section with your name filled in, an install count and a badge. [Make your releases installable](https://installer.dev/docs/maintainers) lists the file names the script recognizes.

## Why maintainers use it

- **No install script to maintain.** musl, Rosetta 2, ARM, busybox `ash` and Windows PowerShell 5.1 are already handled, and a fix reaches every repository at once.
- **Anyone can paste one line.** Your users need a terminal, not a package manager, which counts for projects that reach people without Homebrew.
- **Before and beside package managers.** The commands work from your first release, before Homebrew, winget or apt pick the project up, and next to them afterwards. In CI they need no package manager setup, and most installs finish in under a second.
- **Update and uninstall included.** `update.installer.dev` upgrades every install at once, and the same command on `un.installer.dev` removes it.
- **No lock-in.** Installed programs never call installer.dev, and [Self-hosting](https://installer.dev/docs/self-hosting) shows how to serve the script next to your releases.
- **Release notes.** [Release tools](https://installer.dev/docs/release-tools) adds the commands to every release from GoReleaser, Release Drafter, semantic-release, action-gh-release or cargo-dist.

## What your users get

- The script asks GitHub for the release from the user's machine. The installer.dev server never calls GitHub and never sees a token.
- It picks the file that fits the OS, the CPU and the C library, with Rosetta 2 and x64 emulation as fallbacks.
- It verifies the download against GitHub's SHA-256 digest or the release's checksum file.
- It installs into `~/.local` or `%LOCALAPPDATA%`, and asks before it edits a shell file or the user PATH.
- It upgrades in place on the next run.

Every URL also works on the short domain `instl.sh`. Open the URL in a browser to read the script first. [How it works](https://installer.dev/docs/how-it-works) walks through every step.

## Development

The site is an Astro app on Vercel. The scripts are generated in `src/lib/instl/` from the POSIX `sh` and PowerShell templates in `src/lib/instl/templates/`, and install counts live in Postgres. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup, the rules for the scripts and how to send a change.

```sh
pnpm install
task dev       # http://localhost:4321
task check     # typecheck, tests, build
task test:e2e  # install cycle on a clean container, needs Docker
```

The tests run every script through `shellcheck`, `dash`, `bash` and `zsh` when they are installed, and the Windows tests need `pwsh` on PATH or in `PWSH`.

## License

[MIT](LICENSE)
