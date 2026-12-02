#!/usr/bin/env bash
# Benchmarks the generated Unix install script: the working tree against a git ref.
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source-path=SCRIPTDIR source=lib.sh
source "${script_dir}/lib.sh"

snapshot='test/instl/__snapshots__/install.sh'
default_repos=(installer/demo BurntSushi/ripgrep cli/cli neovim/neovim helix-editor/helix oven-sh/bun)

usage() {
	cat <<-EOF
		Usage: $(basename "$0") [options]

		Times full installs with the Unix install script of the working tree and of
		a git ref, and prints the median per repository. By default the installs run
		against a local copy of each release, so the numbers show what the script
		costs on this machine without the network. The first run downloads the
		releases into the cache.

		The script under test is the linux snapshot (${snapshot}),
		so run "task test:update" after a template change.

		Options:
		  -r, --repo <owner/repo>  Repository to install, repeatable
		                           (default: ${default_repos[*]})
		  -b, --base <ref>         Git ref to compare against (default: HEAD)
		      --runs <n>           Installs per script and repository (default: 9)
		      --shell <command>    Shell that runs the script (default: sh)
		      --live               Install from GitHub instead of the local copy,
		                           which adds the network to every run
		  -h, --help               Show this help
		  -v, --verbose            Print what is happening in detail
		  -n, --dry-run            Show write operations without running them
	EOF
}

# The script for one repository, from a snapshot on stdin.
script_for() {
	local owner="${1%%/*}" name="${1#*/}"
	sed -e "s|^INSTL_OWNER=.*|INSTL_OWNER='${owner}'|" -e "s|^INSTL_REPO=.*|INSTL_REPO='${name}'|" \
		-e "s|^INSTL_SLUG=.*|INSTL_SLUG='$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]')'|"
}

# A curl that answers from the release copies under $FAKE_GITHUB.
write_fake_curl() {
	cat >"$1" <<-'CURL'
		#!/bin/sh
		out=""; format=""; url=""
		while [ $# -gt 0 ]; do
			case "$1" in
				--output) out=$2; shift ;;
				--write-out) format=$2; shift ;;
				--config) cat >/dev/null; shift ;;
				--proto | --retry | --retry-delay | --connect-timeout | --speed-limit | --speed-time | --user-agent | --header) shift ;;
				-*) ;;
				*) url=$1 ;;
			esac
			shift
		done
		case "$url" in
			https://api.github.com/*) file="$FAKE_GITHUB/api/${url#https://api.github.com/}.json" ;;
			https://github.com/*) file="$FAKE_GITHUB/files/${url#https://github.com/}" ;;
		esac
		if [ -f "$file" ]; then
			if [ "$out" = - ]; then cat "$file"; else cp "$file" "$out"; fi
			status=200
		else
			[ "$out" = - ] || printf '{"message":"Not Found"}' >"$out"
			status=404
		fi
		if [ -n "$format" ]; then printf '%s' "$status"; exit 0; fi
		[ "$status" = 200 ] || exit 22
	CURL
	chmod +x "$1"
}

# Runs one install into a fresh home. install_once <script> [extra env]...
install_once() {
	local script="$1"
	shift
	rm -rf "${work:?}/home"
	mkdir "${work}/home"
	env HOME="${work}/home" XDG_DATA_HOME= INSTL_HOME= INSTL_BIN_DIR= INSTL_MODIFY_PATH=no TERM=dumb \
		PATH="${run_path}" FAKE_GITHUB="${cache}" "$@" "${shell_command[@]}" "${script}"
}

# Downloads the release listing and, by running the script until it finds
# every file, the files it installs.
fetch_release() {
	local repo="$1" script="$2" listing="${cache}/api/repos/$1/releases/latest.json" output url file
	if [[ ! -s $listing ]]; then
		debug "fetching the latest release of ${repo}"
		mkdir -p "$(dirname "$listing")"
		curl -fsSL ${token:+-H "Authorization: Bearer ${token}"} "https://api.github.com/repos/${repo}/releases/latest" -o "$listing" ||
			die "Could not fetch the latest release of ${repo}" 'GitHub allows 60 anonymous API requests per hour. Set GITHUB_TOKEN to raise the limit.'
		printf '{}' >"${cache}/api/repos/${repo}.json"
	fi
	for _ in 1 2 3; do
		output="$(install_once "$script" INSTL_VERBOSE=1 2>&1)" && return 0
		url="$(printf '%s\n' "$output" | grep -o 'https://github.com/[^ ]*' | tail -n 1 || true)"
		[[ -n $url ]] || die "The install of ${repo} failed" "$(printf '%s\n' "$output" | tail -n 3)"
		file="${cache}/files/${url#https://github.com/}"
		debug "fetching ${url}"
		mkdir -p "$(dirname "$file")"
		curl -fsSL "$url" -o "$file" || die "Could not download ${url}"
	done
	die "The install of ${repo} still fails with its files in the cache" "$(printf '%s\n' "$output" | tail -n 3)"
}

# Prints the median of <runs> installs in milliseconds.
measure() {
	local script="$1" i start end
	local -a times=()
	for ((i = 0; i < runs; i++)); do
		start="${EPOCHREALTIME/[.,]/}"
		install_once "$script" >"${work}/install.log" 2>&1 || die "An install with ${script##*/} failed" "$(tail -n 4 "${work}/install.log")"
		end="${EPOCHREALTIME/[.,]/}"
		times+=($(((end - start) / 1000)))
	done
	printf '%s\n' "${times[@]}" | sort -n | sed -n "$(((runs + 1) / 2))p"
}

main() {
	local base='HEAD' runs=9 live=0 repo
	local -a repos=() shell_command=(sh)

	while [[ $# -gt 0 ]]; do
		case "$1" in
		-h | --help)
			usage
			exit 0
			;;
		-v | --verbose) verbose=1 ;;
		-n | --dry-run) dry_run=1 ;;
		-r | --repo)
			repos+=("${2:?--repo needs a value}")
			shift
			;;
		-b | --base)
			base="${2:?--base needs a value}"
			shift
			;;
		--runs)
			runs="${2:?--runs needs a value}"
			shift
			;;
		--shell)
			read -r -a shell_command <<<"${2:?--shell needs a value}"
			shift
			;;
		--live) live=1 ;;
		*) die "Unknown option: $1" ;;
		esac
		shift
	done
	((${#repos[@]})) || repos=("${default_repos[@]}")
	[[ $runs =~ ^[1-9][0-9]*$ ]] || die "--runs must be a positive number, not \"${runs}\""
	for repo in "${repos[@]}"; do
		[[ $repo =~ ^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$ ]] || die "Not a repository: ${repo}" 'Pass it as owner/repo.'
	done

	need git curl tar sed sort mktemp "${shell_command[0]}"
	[[ -n ${EPOCHREALTIME:-} ]] || die 'This script needs bash 5 for its clock'
	cd "${script_dir}/.."
	need_file "$snapshot" 'install script snapshot'
	git cat-file -e "${base}:${snapshot}" 2>/dev/null || die "${base} holds no ${snapshot}"

	local cache="${XDG_CACHE_HOME:-$HOME/.cache}/instl-bench" token="${GITHUB_TOKEN:-${GH_TOKEN:-}}"
	local work run_path="$PATH" source_name
	((dry_run)) && dry_banner
	debug "base: $(git rev-parse --short "$base")  runs: ${runs}  shell: ${shell_command[*]}  cache: ${cache}"

	if ((dry_run)); then
		section 'Install benchmark' "$( ((live)) && printf 'against GitHub' || printf 'local releases')"
		for repo in "${repos[@]}"; do
			((live)) || [[ -s ${cache}/api/repos/${repo}/releases/latest.json ]] || run curl "https://api.github.com/repos/${repo}/releases/latest" -o "${cache}/…"
			run "${shell_command[@]}" "install script of ${repo}" "(${runs} times each for ${base} and the working tree, into a temporary home)"
		done
		return 0
	fi

	work="$(mktemp -d)"
	# Expanded now: main's variables are gone when the trap runs.
	# shellcheck disable=SC2064
	trap "rm -rf '${work}'" EXIT
	mkdir -p "${work}/bin" "${work}/base" "${work}/tree" "$cache"
	for repo in "${repos[@]}"; do
		source_name="${repo//\//_}.sh"
		git show "${base}:${snapshot}" | script_for "$repo" >"${work}/base/${source_name}"
		script_for "$repo" <"$snapshot" >"${work}/tree/${source_name}"
	done

	if ((live)); then
		section 'Install benchmark' 'against GitHub'
		[[ -n $token ]] || warn 'No GITHUB_TOKEN set' 'GitHub allows 60 anonymous API requests per hour'
	else
		section 'Install benchmark' 'local releases'
		write_fake_curl "${work}/bin/curl"
		run_path="${work}/bin:${PATH}"
		for repo in "${repos[@]}"; do
			fetch_release "$repo" "${work}/tree/${repo//\//_}.sh"
		done
	fi

	local before after change tone
	local -a rows=()
	for repo in "${repos[@]}"; do
		source_name="${repo//\//_}.sh"
		before="$(measure "${work}/base/${source_name}")"
		after="$(measure "${work}/tree/${source_name}")"
		change=$(((after - before) * 100 / before))
		tone=muted
		((change <= -5)) && tone=success
		((change >= 5)) && tone=danger
		rows+=("${repo}|${before} ms|${after} ms|$(chip "$(printf '%+d%%' "$change")" "$tone")")
		debug "${repo}: ${before} ms -> ${after} ms"
	done
	table lrrr "Repository|${base}|Working tree|Change" "${rows[@]}"
	printf '\n'
	summary "${#repos[@]}|repositories" "${runs}|installs each, median" "$(git rev-parse --short "$base")|base|muted"
}

main "$@"
