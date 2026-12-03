#!/bin/sh
# ------------------------------------------------------------------
#    _ _  _ ____ ___ ____ _    _    ____ ____  ___  ____ _  _
#    | |\ | [__   |  |__| |    |    |___ |__/  |  \ |___ |  |
#    | | \| ___]  |  |  | |___ |___ |___ |  \ .|__/ |___  \/
#
#    Install scripts for GitHub releases      https://installer.dev
# ------------------------------------------------------------------
#
# Updater for every installer.dev install
#
#   curl -fsSL https://update.installer.dev/install.sh | sh
#
# This script updates every installer.dev install in your home directory to its latest release.
# Pinned installs keep their version.
# It needs no sudo and touches nothing outside your user account.
#
# Docs:   https://installer.dev/docs
# Source: https://github.com/installer/installer
#
# installer.dev only fetches releases that the maintainers of each project
# published on GitHub. It is not affiliated with them, does not review
# their releases and is not responsible for their software.
# Terms: https://installer.dev/terms
#
# Version: 0000000 - 2000-01-01-000000

[ -n "${ZSH_VERSION:-}" ] && emulate sh
set -eu

INSTL_ORIGIN='https://installer.dev'
INSTL_OWNER=''
INSTL_REPO=''
INSTL_SLUG=''
INSTL_VERSION=''
INSTL_MATCH=''
INSTL_VERBOSE="${INSTL_VERBOSE:-0}"
instl_windows_command='irm https://update.installer.dev/install.ps1 | iex'

# Terminal output. Everything goes to stderr so stdout stays free for callers.
# Colors use the 16 standard ANSI colors, so the terminal theme decides the
# actual shades: green is the accent, yellow and red mark warnings and errors. NO_COLOR and FORCE_COLOR follow no-color.org and
# force-color.org; glyphs fall back to ASCII outside UTF-8 locales.

ui_init() {
	ui_color=0
	if [ -n "${NO_COLOR:-}" ]; then
		ui_color=0
	elif [ -n "${FORCE_COLOR:-}" ] && [ "${FORCE_COLOR}" != "0" ]; then
		ui_color=1
	elif [ -t 2 ] && [ "${TERM:-dumb}" != "dumb" ]; then
		ui_color=1
	fi

	if [ "$ui_color" = 1 ]; then
		esc=$(printf '\033')
		c_reset="${esc}[0m"
		c_bold="${esc}[1m"
		c_dim="${esc}[2m"
		c_red="${esc}[31m"
		c_green="${esc}[32m"
		c_yellow="${esc}[33m"
		c_clear_line="$(printf '\r')${esc}[2K"
	else
		c_reset=""
		c_bold=""
		c_dim=""
		c_red=""
		c_green=""
		c_yellow=""
		c_clear_line=""
	fi

	# shellcheck disable=SC2034 # Not every script uses every glyph.
	case "${LC_ALL:-${LC_CTYPE:-${LANG:-}}}" in
		*UTF-8* | *utf-8* | *UTF8* | *utf8*)
			g_head="◆"
			g_step="◇"
			g_wait="◒"
			g_bar="│"
			g_end="└"
			g_warn="▲"
			g_error="■"
			g_dot="·"
			g_arrow="→"
			;;
		*)
			g_head="*"
			g_step="o"
			g_wait="~"
			g_bar="|"
			g_end="'-"
			g_warn="!"
			g_error="x"
			g_dot="-"
			g_arrow="->"
			;;
	esac
	ui_waiting=0
	# Scripts that work through several installs set ui_scope to the padded
	# owner/repo, which prefixes progress, warnings and errors, and ui_quiet=1
	# to print one line per install instead of every step.
	ui_scope=""
	ui_quiet=0
}

ui_print() {
	ui_settle
	printf '%s\n' "$1" >&2
}

# Removes a pending "working on it" line before the next line replaces it.
ui_settle() {
	if [ "$ui_waiting" = 1 ]; then
		printf '%s' "$c_clear_line" >&2
		ui_waiting=0
	fi
}

# Opens the output with a blank line, which sets it apart from the command
# that started the script.
ui_header() {
	ui_print ""
	ui_print "${c_green}${g_head}${c_reset}  ${c_bold}installer.dev${c_reset} ${c_dim}${g_dot}${c_reset} $1"
	ui_bar
}

ui_bar() {
	ui_print "${c_dim}${g_bar}${c_reset}"
}

# A finished step: ui_step <label> <value>
ui_step() {
	[ "$ui_quiet" = 1 ] && return 0
	ui_settle
	printf '%s  %-11s %s\n' "${c_green}${g_step}${c_reset}" "$1" "$2" >&2
}

# A step in progress. Only shown on color terminals, where the next line can
# overwrite it.
ui_wait() {
	if [ -n "$c_clear_line" ]; then
		ui_settle
		printf '%s  %s' "${c_green}${g_wait}${c_reset}" "${ui_scope}${c_dim}$1${c_reset}" >&2
		ui_waiting=1
	fi
}

# A detail line in the gutter.
ui_note() {
	ui_print "${c_dim}${g_bar}${c_reset}  $1"
}

# Diagnostics, shown with INSTL_VERBOSE=1 or the /verbose script URL. Users
# paste this output into public issues, so every path under $HOME shows as ~.
ui_debug() {
	if [ "$INSTL_VERBOSE" = 1 ]; then
		ui_print "${c_dim}${g_bar}  ${g_dot} $(redact_home "$1")${c_reset}"
	fi
}

ui_warn() {
	ui_print "${c_yellow}${g_warn}${c_reset}  ${ui_scope}$1"
}

ui_end() {
	ui_print "${c_dim}${g_end}${c_reset}  $1"
}

# Prints an error with optional detail lines and exits. With instl_batch=1
# it only ends the subshell that handles one install, and the caller goes on.
die() {
	ui_print "${c_red}${g_error}${c_reset}  ${ui_scope}${c_bold}$1${c_reset}"
	shift
	for ui_line in "$@"; do
		ui_note "$ui_line"
	done
	if [ "${instl_batch:-0}" = 1 ]; then
		exit 1
	elif [ "${instl_changed:-0}" = 1 ]; then
		ui_end "${c_red}Stopped after a partial change${c_reset}"
	else
		ui_end "${c_dim}Nothing was changed${c_reset}"
	fi
	exit 1
}

# Value styling helpers.
em() {
	printf '%s' "${c_green}$1${c_reset}"
}

dim() {
	printf '%s' "${c_dim}$1${c_reset}"
}

code() {
	printf '%s' "${c_bold}$1${c_reset}"
}

# The command the closing line tells the user to run.
cmd() {
	printf '%s' "${c_bold}${c_green}$1${c_reset}"
}

# Replaces a leading $HOME with ~ for display.
tilde() {
	case "$1" in
		"$HOME") printf '~' ;;
		"$HOME"/*) printf '~%s' "${1#"$HOME"}" ;;
		*) printf '%s' "$1" ;;
	esac
}

# Replaces $HOME with ~ wherever it appears in a line. Only a whole path
# component counts: with HOME=/home/al, /home/alice stays as it is.
redact_home() {
	redact_rest=$1
	redact_out=""
	redact_dir=${HOME%/}
	if [ -n "$redact_dir" ]; then
		while :; do
			case "$redact_rest" in
				*"$redact_dir"*) ;;
				*) break ;;
			esac
			redact_out="$redact_out${redact_rest%%"$redact_dir"*}"
			redact_rest=${redact_rest#*"$redact_dir"}
			case "$redact_rest" in
				"" | /* | " "* | ")"*) redact_out="$redact_out~" ;;
				*) redact_out="$redact_out$redact_dir" ;;
			esac
		done
	fi
	printf '%s' "$redact_out$redact_rest"
}

human_size() {
	awk -v b="${1:-0}" 'BEGIN {
		if (b !~ /^[0-9]+$/ || b == 0) exit
		split("B KB MB GB", u, " ")
		i = 1
		while (b >= 1000 && i < 4) { b /= 1000; i++ }
		printf(i == 1 ? "%d %s" : "%.1f %s", b, u[i])
	}'
}

# Host detection: OS, CPU, C library, available tools and install locations.

# shellcheck disable=SC2034 # Not every script splits fields.
tab='	'

have() {
	command -v "$1" >/dev/null 2>&1
}

detect_host() {
	host_os_name=$(uname -s)
	case "$host_os_name" in
		Linux) host_os=linux ;;
		Darwin) host_os=darwin ;;
		FreeBSD) host_os=freebsd ;;
		NetBSD) host_os=netbsd ;;
		OpenBSD) host_os=openbsd ;;
		MINGW* | MSYS* | CYGWIN*)
			die "This shell runs on Windows" \
				"Run this in PowerShell instead:" \
				"$(code "$instl_windows_command")"
			;;
		*) die "Unsupported operating system: $host_os_name" ;;
	esac

	host_arch_name=$(uname -m)
	case "$host_arch_name" in
		x86_64 | amd64) host_arch=x86_64 ;;
		aarch64 | arm64) host_arch=arm64 ;;
		armv7* | armv8l) host_arch=armv7 ;;
		armv6*) host_arch=armv6 ;;
		armv5*) host_arch=armv5 ;;
		i386 | i486 | i586 | i686 | x86) host_arch=i386 ;;
		riscv64) host_arch=riscv64 ;;
		ppc64le) host_arch=ppc64le ;;
		ppc64) host_arch=ppc64 ;;
		s390x) host_arch=s390x ;;
		loongarch64) host_arch=loong64 ;;
		*) host_arch=$host_arch_name ;;
	esac

	# An x86_64 shell under Rosetta still runs on Apple silicon.
	if [ "$host_os" = darwin ] && [ "$host_arch" = x86_64 ] &&
		[ "$(sysctl -n sysctl.proc_translated 2>/dev/null || true)" = 1 ]; then
		host_arch=arm64
	fi

	# A 32-bit userland on a 64-bit kernel needs 32-bit binaries.
	if [ "$host_os" = linux ] && [ "$(getconf LONG_BIT 2>/dev/null || true)" = 32 ]; then
		case "$host_arch" in
			x86_64) host_arch=i386 ;;
			arm64) host_arch=armv7 ;;
		esac
	fi

	host_libc=""
	if [ "$host_os" = linux ]; then
		host_libc=gnu
		if ls /lib/ld-musl-* >/dev/null 2>&1 || { ldd --version 2>&1 || true; } | grep -qi musl; then
			host_libc=musl
		fi
	fi

	# Some projects ship separate builds for x86_64 CPUs without AVX2.
	host_avx2=1
	if [ "$host_arch" = x86_64 ]; then
		case "$host_os" in
			linux) grep -q avx2 /proc/cpuinfo 2>/dev/null || host_avx2=0 ;;
			darwin) sysctl -n machdep.cpu.leaf7_features 2>/dev/null | grep -qi avx2 || host_avx2=0 ;;
		esac
	fi

	ui_debug "uname: $host_os_name $host_arch_name -> os=$host_os arch=$host_arch libc=${host_libc:-none} avx2=$host_avx2"
}

detect_tools() {
	if have curl; then
		http_tool=curl
	elif have wget; then
		http_tool=wget
	else
		die "Neither curl nor wget is installed" "Install one of them and run the command again."
	fi
	have tar || die "tar is not installed" "Install tar and run the command again."
	have mktemp || die "mktemp is not installed"

	have_unzip=0
	if have unzip || have bsdtar || have python3; then
		have_unzip=1
	elif have busybox && busybox unzip >/dev/null 2>&1; then
		have_unzip=1
	fi
	have_xz=0
	have xz && have_xz=1
	have_bzip2=0
	have bzip2 && have_bzip2=1
	have_zstd=0
	have zstd && have_zstd=1
	have_gzip=0
	have gzip && have_gzip=1

	sha256_tool=""
	if have sha256sum; then
		sha256_tool=sha256sum
	elif have shasum; then
		sha256_tool=shasum
	elif have openssl; then
		sha256_tool=openssl
	fi

	ui_debug "tools: http=$http_tool gzip=$have_gzip unzip=$have_unzip xz=$have_xz bzip2=$have_bzip2 zstd=$have_zstd sha256=${sha256_tool:-none}"
}

# Prints a path without trailing slashes. Links are compared with the paths
# as text, so "/opt/bin/" and "/opt/bin" have to come out the same.
trim_slashes() {
	trimmed=$1
	while :; do
		case "$trimmed" in
			?*/) trimmed=${trimmed%/} ;;
			*) break ;;
		esac
	done
	printf '%s' "$trimmed"
}

# Install locations. INSTL_HOME holds one directory per installed repo,
# INSTL_BIN_DIR the command links. Root installs go system-wide.
resolve_paths() {
	if [ "$(id -u)" = 0 ]; then
		# cloud-init and system services start root scripts without HOME.
		[ -n "${HOME:-}" ] || HOME=~root
		default_home=/usr/local/lib/instl
		default_bin=/usr/local/bin
	else
		[ -n "${HOME:-}" ] || die "HOME is not set"
		default_home="${XDG_DATA_HOME:-$HOME/.local/share}/instl"
		default_bin="$HOME/.local/bin"
	fi
	instl_home="${INSTL_HOME:-$default_home}"
	bin_dir="${INSTL_BIN_DIR:-$default_bin}"
	# A quoted or YAML value reaches the script with its tilde unexpanded.
	case "$instl_home" in \~ | \~/*) instl_home="$HOME${instl_home#"~"}" ;; esac
	case "$bin_dir" in \~ | \~/*) bin_dir="$HOME${bin_dir#"~"}" ;; esac
	# Receipts and the lists the scripts work through hold one path per line.
	case "$instl_home$bin_dir" in
		*"
"*) die "INSTL_HOME and INSTL_BIN_DIR must not contain a line break" ;;
	esac
	case "$instl_home" in /*) ;; *) die "INSTL_HOME must be an absolute path: $instl_home" ;; esac
	case "$bin_dir" in /*) ;; *) die "INSTL_BIN_DIR must be an absolute path: $bin_dir" ;; esac
	instl_home=$(trim_slashes "$instl_home")
	bin_dir=$(trim_slashes "$bin_dir")

	app_dir="$instl_home/$INSTL_SLUG"
	# shellcheck disable=SC2034 # The scripts for all installs read other receipts.
	receipt="$app_dir/.instl-receipt"

	ui_debug "paths: home=$instl_home bin=$bin_dir app=$app_dir"
}

# A failed redirection on a builtin ends a non-interactive shell, so the tty
# probe runs in a subshell.
can_prompt() {
	[ -z "${CI:-}" ] && (: </dev/tty) 2>/dev/null
}

make_temp_dir() {
	tmp_dir=$(mktemp -d 2>/dev/null || mktemp -d -t instl) || die "Could not create a temporary directory"
	set_traps
	ui_debug "temp: $tmp_dir"
}

# The directory an install is unpacked and put together in before it is
# swapped in. It lies in $instl_home, so the swap never crosses a file system. $$ is the
# same in the subshells of the update, so the main shell cleans up after them.
staging_path() {
	printf '%s' "$instl_home/.staging/$$"
}

# Removes the temporary files, and the staging directory of an install that
# did not get to its swap.
cleanup() {
	ui_settle
	# Background downloads and checksums of an install that stopped early.
	# shellcheck disable=SC2086 # Each variable holds one process ID or nothing.
	kill ${sums_pid:-} ${hash_pid:-} 2>/dev/null || true
	rm -rf "${tmp_dir:?}"
	cleanup_staging=$(staging_path)
	if [ -d "$cleanup_staging" ] && [ ! -e "$cleanup_staging/keep" ]; then
		rm -rf "$cleanup_staging"
		# Both go only when empty: the staging parent, and an install home
		# that the failed first install created.
		rmdir "${cleanup_staging%/*}" 2>/dev/null || true
		rmdir "$instl_home" 2>/dev/null || true
	fi
}

set_traps() {
	trap cleanup EXIT
	trap 'cleanup; exit 129' HUP
	trap 'cleanup; exit 130' INT
	trap 'cleanup; exit 143' TERM
}

# Reads a value from a receipt file: receipt_get <file> <key>
receipt_get() {
	[ -f "$1" ] || return 0
	while IFS= read -r receipt_line || [ -n "$receipt_line" ]; do
		case "$receipt_line" in
			"$2="*)
				printf '%s\n' "${receipt_line#*=}"
				return 0
				;;
		esac
	done <"$1"
	return 0
}

# GitHub access: the release lookup runs on this machine, against the public
# API. GITHUB_TOKEN or GH_TOKEN raises the rate limit from 60 to 5000 requests
# per hour; it is only ever sent to api.github.com.

# wget for the API: api_wget <output file> [wget arguments]
api_wget() {
	api_out=$1
	shift
	[ "$have_gzip" = 0 ] || set -- --header="Accept-Encoding: gzip" "$@"
	wget --quiet --server-response -T 20 --output-document="$api_out" --user-agent="installer.dev" \
		--header="Accept: application/vnd.github+json" --header="X-GitHub-Api-Version: 2022-11-28" \
		"$@" "$api_url" 2>"$tmp_dir/wget.err" || true
}

# Fetches an API path into a file and sets api_status to the HTTP status
# (000 when the request failed before an answer arrived). The answer travels
# gzipped where gzip is installed: a release with many files shrinks from
# some 100 KB to a tenth.
api_get() {
	api_url="https://api.github.com$1"
	api_token="${GITHUB_TOKEN:-${GH_TOKEN:-}}"
	# The token goes into a header and a config file. A quote or a line break
	# in it would add lines of its own to either.
	case "$api_token" in
		*[!A-Za-z0-9_.=+/~-]*)
			die "GITHUB_TOKEN or GH_TOKEN holds characters that no GitHub token has" \
				"Check it for quotes, spaces and line breaks, or unset it."
			;;
	esac
	ui_debug "GET $api_url$([ -n "$api_token" ] && printf ' (with token)')"
	if [ "$http_tool" = curl ]; then
		# The token goes through a config file on stdin so it never shows up in
		# the process list.
		api_status=$(
			{
				printf 'header = "Accept: application/vnd.github+json"\n'
				printf 'header = "X-GitHub-Api-Version: 2022-11-28"\n'
				[ "$have_gzip" = 0 ] || printf 'header = "Accept-Encoding: gzip"\n'
				[ -n "$api_token" ] && printf 'header = "Authorization: Bearer %s"\n' "$api_token"
				true
			} | curl --config - --proto '=https' --tlsv1.2 --silent --show-error --location \
				--retry 3 --retry-delay 1 --connect-timeout 20 --speed-limit 1 --speed-time 30 \
				--user-agent "installer.dev" --output "$2" --write-out '%{http_code}' "$api_url" 2>"$tmp_dir/curl.err"
		) || api_status=000
	else
		if [ -z "$api_token" ]; then
			api_wget "$2"
		elif wget --version 2>/dev/null | grep -q "GNU Wget"; then
			# GNU wget takes the token from a startup file, which keeps it out of
			# the process list. The file starts with the user's own settings,
			# because --config replaces theirs.
			{
				cat "${WGETRC:-$HOME/.wgetrc}" 2>/dev/null || true
				printf '\nheader = Authorization: Bearer %s\n' "$api_token"
			} >"$tmp_dir/wgetrc"
			api_wget "$2" --config="$tmp_dir/wgetrc"
		else
			# busybox wget reads no such file, so the token is an argument.
			api_wget "$2" --header="Authorization: Bearer $api_token"
		fi
		api_status=$(sed -n 's/.*HTTP\/[0-9.]* \([0-9][0-9][0-9]\).*/\1/p' "$tmp_dir/wget.err" | tail -n 1)
		[ -n "$api_status" ] || api_status=000
		if [ -z "${wget_warned:-}" ] && grep -q "certificate validation not implemented" "$tmp_dir/wget.err"; then
			wget_warned=1
			ui_warn "This wget cannot verify TLS certificates. Install curl for a verified connection."
		fi
	fi
	# gzip fails on an answer that came uncompressed, which then stays as it is.
	if [ "$have_gzip" = 1 ] && gzip -dc "$2" >"$2.plain" 2>/dev/null; then
		mv "$2.plain" "$2"
	fi
	ui_debug "HTTP $api_status"
}

# Downloads a public URL to a file, or to stdout when the file is "-".
# Returns non-zero on failure.
download() {
	ui_debug "GET $1"
	if [ "$http_tool" = curl ]; then
		curl --proto '=https' --tlsv1.2 --fail --silent --show-error --location \
			--retry 3 --retry-delay 1 --connect-timeout 20 --speed-limit 1 --speed-time 30 \
			--user-agent "installer.dev" --output "$2" "$1"
	else
		wget --quiet -T 20 --user-agent="installer.dev" --output-document="$2" "$1"
	fi
}

# Looks up the release (pinned or latest) and leaves the parsed listing in
# $tmp_dir/release.txt and the tag in release_tag.
fetch_release() {
	if [ -n "$INSTL_VERSION" ] && [ "$INSTL_VERSION" != latest ]; then
		case "$INSTL_VERSION" in
			*[!A-Za-z0-9._+/-]* | *..*) die "INSTL_VERSION is not a valid release tag: $INSTL_VERSION" ;;
		esac
		release_path="/repos/$INSTL_OWNER/$INSTL_REPO/releases/tags/$INSTL_VERSION"
	else
		release_path="/repos/$INSTL_OWNER/$INSTL_REPO/releases/latest"
	fi

	ui_wait "Looking up the release"
	api_get "$release_path" "$tmp_dir/release.json"
	LC_ALL=C awk -f "$tmp_dir/release.awk" "$tmp_dir/release.json" >"$tmp_dir/release.txt" 2>/dev/null || true
	# The message and the tag come first in the listing.
	api_message=""
	release_tag=""
	while IFS= read -r release_line; do
		case "$release_line" in
			"message$tab"*) api_message=${release_line#*"$tab"} ;;
			"tag$tab"*) release_tag=${release_line#*"$tab"} ;;
			*) break ;;
		esac
	done <"$tmp_dir/release.txt"

	case "$api_status" in
		200) ;;
		404)
			api_get "/repos/$INSTL_OWNER/$INSTL_REPO" "$tmp_dir/repo.json"
			if [ "$api_status" = 404 ]; then
				die "Repository $INSTL_OWNER/$INSTL_REPO not found" \
					"It may be private, renamed or deleted. Check $(em "https://github.com/$INSTL_OWNER/$INSTL_REPO")"
			elif [ -n "$INSTL_VERSION" ] && [ "$INSTL_VERSION" != latest ]; then
				die "Release $INSTL_VERSION not found in $INSTL_OWNER/$INSTL_REPO" \
					"See the published releases at $(em "https://github.com/$INSTL_OWNER/$INSTL_REPO/releases")"
			else
				die "$INSTL_OWNER/$INSTL_REPO has no published release" \
					"Drafts and pre-releases are not installed. Releases: $(em "https://github.com/$INSTL_OWNER/$INSTL_REPO/releases")"
			fi
			;;
		401)
			die "GitHub rejected the token in GITHUB_TOKEN or GH_TOKEN" "Unset it or replace it with a valid token."
			;;
		403 | 429)
			case "$api_message" in
				*"rate limit"*)
					die "GitHub API rate limit reached" \
						"Anonymous requests are limited to 60 per hour per IP address." \
						"Wait a while, or set GITHUB_TOKEN to a GitHub token and run the command again."
					;;
			esac
			die "GitHub refused the request (HTTP $api_status)" "${api_message:-No details were returned.}"
			;;
		000)
			die "Could not reach api.github.com" \
				"Check your network connection and proxy settings." \
				"$(cat "$tmp_dir/curl.err" "$tmp_dir/wget.err" 2>/dev/null | head -n 1)"
			;;
		*)
			die "GitHub returned HTTP $api_status" "${api_message:-No details were returned.}"
			;;
	esac

	[ -n "$release_tag" ] || die "GitHub returned a release without a tag"
}

# Splits the first tab-separated field off $fields into $field. Fields may
# be empty, which rules out splitting on IFS.
take_field() {
	field=${fields%%"$tab"*}
	case "$fields" in
		*"$tab"*) fields=${fields#*"$tab"} ;;
		*) fields="" ;;
	esac
}

# Picks the asset for this host. Sets asset_name, asset_url, asset_digest,
# asset_size, asset_format, asset_note, and sums_name/sums_url when the
# release publishes a checksum file.
choose_asset() {
	# The terms go into awk -v, which reads backslashes as escapes.
	case "$INSTL_MATCH" in
		*[!A-Za-z0-9._+,-]*) die "INSTL_MATCH is not a valid file match: $INSTL_MATCH" \
			"Use letters, digits and . _ + -, with commas between terms." ;;
	esac
	[ -z "$INSTL_MATCH" ] || ui_debug "match: $INSTL_MATCH"
	LC_ALL=C awk -v mode=select -v os="$host_os" -v arch="$host_arch" -v libc="$host_libc" \
		-v avx2="$host_avx2" -v repo="${INSTL_SLUG#*/}" -v want="$INSTL_MATCH" \
		-v have_unzip="$have_unzip" -v have_xz="$have_xz" -v have_bzip2="$have_bzip2" -v have_zstd="$have_zstd" \
		-f "$tmp_dir/assets.awk" "$tmp_dir/release.txt" >"$tmp_dir/choice.txt"

	if [ "$INSTL_VERBOSE" = 1 ]; then
		sort -t '	' -k2,2nr "$tmp_dir/choice.txt" | sed -n 's/^cand	\([^	]*\)	\(.*\)$/\1 \2/p' | while IFS= read -r line; do
			ui_debug "candidate: $line"
		done
		sed -n 's/^skip	[^	]*	\(.*\)$/\1/p' "$tmp_dir/choice.txt" | while IFS= read -r line; do
			ui_debug "no match: $line"
		done
	fi

	best=""
	sums_name=""
	sums_url=""
	while IFS= read -r choice_line; do
		case "$choice_line" in
			"best$tab"*) best=${choice_line#*"$tab"} ;;
			"sums$tab"*)
				choice_line=${choice_line#*"$tab"}
				sums_name=${choice_line%%"$tab"*}
				sums_url=${choice_line#*"$tab"}
				;;
		esac
	done <"$tmp_dir/choice.txt"
	if [ -z "$best" ]; then
		asset_count=$(grep -c '^asset	' "$tmp_dir/release.txt" || true)
		if [ "$asset_count" = 0 ]; then
			die "Release $release_tag of $INSTL_OWNER/$INSTL_REPO has no files attached" \
				"installer.dev installs prebuilt binaries from release assets."
		fi
		if grep -q '^skip	' "$tmp_dir/choice.txt"; then
			die "No file in release $release_tag for $host_os/$host_arch matches \"$INSTL_MATCH\"" \
				"Files that fit: $(sed -n 's/^skip	[^	]*	\(.*\)$/\1/p' "$tmp_dir/choice.txt" | head -n 12 | tr '\n' ' ')" \
				"Every comma-separated term has to appear in the file name."
		fi
		die "No file in release $release_tag fits $host_os/$host_arch" \
			"Published files: $(sed -n 's/^asset	\([^	]*\).*/\1/p' "$tmp_dir/release.txt" | head -n 12 | tr '\n' ' ')" \
			"How installer.dev picks files: $(em "$INSTL_ORIGIN/docs/maintainers")"
	fi

	fields=$best
	take_field && asset_name=$field
	take_field && asset_url=$field
	take_field && asset_digest=$field
	take_field && asset_size=$field
	take_field && asset_format=$field
	take_field && asset_note=$field

	case "$asset_name" in
		"" | . | .. | */*) die "Unexpected file name in release $release_tag: $asset_name" ;;
	esac
	github_url "$asset_url" || die "Unexpected download URL for $asset_name: $asset_url"
	[ -z "$sums_url" ] || github_url "$sums_url" || die "Unexpected download URL for $sums_name: $sums_url"
}

# Tests whether a download URL points at GitHub.
github_url() {
	case "$1" in
		https://github.com/* | https://objects.githubusercontent.com/*) return 0 ;;
	esac
	return 1
}

# Tests whether a download is as long as the release says. A release that
# names no size passes.
size_matches() {
	case "$asset_size" in
		"" | *[!0-9]*) return 0 ;;
	esac
	actual_size=$(wc -c <"$1")
	[ "$((actual_size))" = "$asset_size" ]
}

# Prints "<hash> ..." for a file.
sha256_of() {
	case "$sha256_tool" in
		sha256sum) sha256sum "$1" ;;
		shasum) shasum -a 256 "$1" ;;
		openssl) openssl dgst -sha256 -r "$1" ;;
	esac
}

# Settles what the download is checked against: GitHub's digest, or else the
# release's checksum file, which downloads in the background next to the
# asset.
prepare_verify() {
	expected=""
	sums_pid=""
	hash_pid=""
	case "$asset_digest" in
		sha256:*) expected=${asset_digest#sha256:} ;;
	esac
	if [ -n "$sha256_tool" ] && [ -z "$expected" ] && [ -n "$sums_url" ]; then
		download "$sums_url" "$tmp_dir/sums" &
		sums_pid=$!
	fi
}

# Hashes the download in the background, while it unpacks.
start_hash() {
	if [ -n "$sha256_tool" ] && [ -n "$expected$sums_url" ]; then
		sha256_of "$tmp_dir/asset" >"$tmp_dir/asset.sha256" &
		hash_pid=$!
	fi
}

# Verifies the download against GitHub's digest or the release's checksum
# file. Sets verified_by, or leaves it empty when nothing could be checked.
verify_asset() {
	verified_by=""
	actual=""
	if [ -n "$hash_pid" ]; then
		wait "$hash_pid" || die "Could not compute the SHA-256 of $asset_name"
		hash_pid=""
		IFS= read -r actual <"$tmp_dir/asset.sha256" || true
		actual=${actual%% *}
		[ -n "$actual" ] || die "Could not compute the SHA-256 of $asset_name"
	fi

	if [ -z "$sha256_tool" ]; then
		unverified_reason="no SHA-256 tool (sha256sum, shasum or openssl) is installed"
	elif [ -n "$expected" ]; then
		ui_debug "sha256 expected=$expected actual=$actual (GitHub digest)"
		[ "$actual" = "$expected" ] || die "Checksum mismatch for $asset_name" \
			"expected $expected" "received $actual" "The download was discarded."
		verified_by="GitHub digest"
	elif [ -n "$sums_url" ]; then
		wait "$sums_pid" || die "Could not download $sums_name"
		sums_pid=""
		# A line names the file ("<hash>  name", "<hash> *name", "<hash>  dist/name"
		# or BSD style "SHA256 (name) = <hash>") and carries one or more hex hashes.
		match=$(awk -v name="$asset_name" -v want="$actual" '
			NF == 0 { next }
			{
				lines++
				named = 0
				for (i = 1; i <= NF; i++) {
					f = $i
					sub(/^\*/, "", f); sub(/^\(/, "", f); sub(/\)$/, "", f); sub(/^.*\//, "", f)
					if (f == name) named = 1
				}
				for (i = 1; i <= NF; i++) {
					h = tolower($i)
					if (length(h) != 64 || h !~ /^[0-9a-f]+$/) continue
					if (named) { listed_named = 1; if (h == want) ok_named = 1 }
					listed_any = 1
					if (h == want) ok_any = 1
				}
			}
			END {
				if (listed_named) print ok_named ? "ok" : "mismatch"
				else if (lines == 1 && listed_any) print ok_any ? "ok" : "mismatch"
				else print "missing"
			}' "$tmp_dir/sums")
		ui_debug "sha256 actual=$actual checksum file=$sums_name result=$match"
		case "$match" in
			ok) verified_by=$sums_name ;;
			mismatch) die "Checksum mismatch for $asset_name" "$sums_name lists a different SHA-256." "The download was discarded." ;;
			*) unverified_reason="$sums_name does not list $asset_name" ;;
		esac
	else
		unverified_reason="the release publishes no checksum"
	fi

	if [ -z "$verified_by" ]; then
		if [ "${INSTL_REQUIRE_CHECKSUM:-0}" = 1 ]; then
			die "Could not verify $asset_name" "Reason: $unverified_reason." "INSTL_REQUIRE_CHECKSUM=1 requires a verified download."
		fi
		ui_warn "Not verified: $unverified_reason"
	else
		ui_step "Verified" "sha256 $(dim "$g_dot $verified_by")"
	fi
}

# PATH setup. Nothing is written without consent: interactive runs ask, other
# runs follow INSTL_MODIFY_PATH (all, current or no; default current).

path_has() {
	case ":${PATH:-}:" in
		*":$1:"*) return 0 ;;
	esac
	return 1
}

# The bin dir as written into shell files: "$HOME/..." when under the home
# directory, so the line keeps working if the home directory moves.
bin_dir_expr() {
	# shellcheck disable=SC2016 # $HOME is written literally on purpose.
	case "$bin_dir" in
		"$HOME"/*) printf '$HOME%s' "${bin_dir#"$HOME"}" ;;
		*) printf '%s' "$bin_dir" ;;
	esac
}

# Appends a marked line to a file unless the file already has it.
append_line() {
	if [ -f "$1" ] && grep -qF "$2" "$1"; then
		ui_debug "$(tilde "$1") already has the PATH line"
		path_present=1
		return 0
	fi
	mkdir -p "$(dirname "$1")" || return 1
	if [ -s "$1" ] && [ "$(tail -c 1 "$1" | od -An -c | tr -d ' ')" != '\n' ]; then
		printf '\n' >>"$1" || return 1
	fi
	printf '\n# added by installer.dev\n%s\n' "$2" >>"$1" || return 1
	path_files="${path_files:+$path_files, }$(tilde "$1")"
}

# Writes the PATH line for one shell. Unknown shells get ~/.profile.
configure_shell() {
	posix_line="export PATH=\"$(bin_dir_expr):\$PATH\""
	case "$1" in
		bash)
			append_line "$HOME/.bashrc" "$posix_line"
			# Login shells (macOS Terminal, SSH) read .bash_profile, or .profile
			# when there is none.
			if [ -f "$HOME/.bash_profile" ]; then
				append_line "$HOME/.bash_profile" "$posix_line"
			else
				append_line "$HOME/.profile" "$posix_line"
			fi
			;;
		zsh)
			append_line "${ZDOTDIR:-$HOME}/.zshrc" "$posix_line"
			;;
		fish)
			append_line "${XDG_CONFIG_HOME:-$HOME/.config}/fish/conf.d/instl.fish" \
				"contains -- \"$bin_dir\" \$PATH; or set -gx PATH \"$bin_dir\" \$PATH"
			;;
		nu)
			# shellcheck disable=SC2016 # nushell expression, not shell.
			nu_dir=$(nu --no-config-file --commands '$nu.user-autoload-dirs | first' 2>/dev/null || true)
			[ -n "$nu_dir" ] || nu_dir="${XDG_CONFIG_HOME:-$HOME/.config}/nushell/autoload"
			append_line "$nu_dir/instl.nu" \
				"\$env.PATH = (\$env.PATH | split row (char esep) | prepend '$bin_dir' | uniq)"
			;;
		pwsh)
			# shellcheck disable=SC2016 # PowerShell expression, not shell.
			pwsh_profile=$(pwsh -NoProfile -NonInteractive -Command '$PROFILE.CurrentUserAllHosts' 2>/dev/null || true)
			[ -n "$pwsh_profile" ] || return 0
			append_line "$pwsh_profile" \
				"\$env:PATH = \"$bin_dir\" + [IO.Path]::PathSeparator + \$env:PATH"
			;;
		tcsh | csh)
			if [ "$1" = tcsh ] && [ -f "$HOME/.tcshrc" ]; then
				append_line "$HOME/.tcshrc" "set path = ( \"$bin_dir\" \$path )"
			else
				append_line "$HOME/.cshrc" "set path = ( \"$bin_dir\" \$path )"
			fi
			;;
		*)
			append_line "$HOME/.profile" "$posix_line"
			;;
	esac
}

# Sets all_shells to the current shell and the shells installed on this
# machine, for the "all shells" choice. Only the runs that offer the choice
# call it: every shell that is missing costs a walk through PATH, which takes
# 100 ms and more under WSL.
find_shells() {
	all_shells=""
	for candidate in bash zsh fish nu pwsh tcsh; do
		if have "$candidate"; then
			all_shells="${all_shells:+$all_shells }$candidate"
		fi
	done
	case " $all_shells " in
		*" $current_shell "*) ;;
		*) all_shells="$current_shell${all_shells:+ $all_shells}" ;;
	esac
}

# Asks how to set up PATH. Sets path_mode to all, current or no.
ask_path_mode() {
	ui_print "${c_green}${g_head}${c_reset}  $(tilde "$bin_dir") is not on your PATH. Add it to your shell configuration?"
	ui_note "${c_bold}1${c_reset}  All shells $(dim "($(printf '%s' "$all_shells" | sed 's/ /, /g'))")  $(em recommended)"
	ui_note "${c_bold}2${c_reset}  Current shell only $(dim "($current_shell)")"
	ui_note "${c_bold}n${c_reset}  No, show me how"
	attempts=0
	while :; do
		printf '%s  Choice [1]: ' "${c_dim}${g_bar}${c_reset}" >&2
		answer=""
		read -r answer </dev/tty || answer=n
		case "$answer" in
			"" | 1) path_mode=all; return ;;
			2) path_mode=current; return ;;
			n | N | no | No) path_mode=no; return ;;
		esac
		attempts=$((attempts + 1))
		[ "$attempts" -lt 3 ] || { path_mode=no; return; }
	done
}

setup_path() {
	path_files=""
	path_changed=0
	path_present=0

	# GitHub Actions picks up new PATH entries for later steps from this file.
	if [ -n "${GITHUB_PATH:-}" ] && [ -w "$GITHUB_PATH" ] && ! path_has "$bin_dir"; then
		printf '%s\n' "$bin_dir" >>"$GITHUB_PATH"
		ui_step "PATH" "added to \$GITHUB_PATH $(dim "(later workflow steps)")"
	fi

	if path_has "$bin_dir"; then
		ui_debug "$bin_dir is already on PATH"
		return 0
	fi

	# The directory is written into shell files inside quotes. These characters
	# would end the quotes or run as code when a shell starts.
	case "$bin_dir" in
		*[\"\'\$\`\\:]*)
			ui_warn "PATH unchanged: $(tilde "$bin_dir") has characters that are not safe in a shell file"
			return 0
			;;
	esac

	current_shell=${SHELL:-sh}
	current_shell=${current_shell##*/}
	all_shells=""

	case "${INSTL_MODIFY_PATH:-}" in
		all | 1)
			path_mode=all
			find_shells
			;;
		current | 2) path_mode=current ;;
		no | n | 0) path_mode=no ;;
		"")
			if can_prompt; then
				find_shells
				ask_path_mode
			else
				path_mode=current
			fi
			;;
		*) die "INSTL_MODIFY_PATH must be all, current or no, not \"$INSTL_MODIFY_PATH\"" ;;
	esac
	ui_debug "PATH mode: $path_mode (shell: $current_shell${all_shells:+, all: $all_shells})"

	case "$path_mode" in
		all)
			for shell_name in $all_shells; do
				configure_shell "$shell_name" || ui_warn "Could not update the configuration for $shell_name"
			done
			;;
		current)
			configure_shell "$current_shell" || ui_warn "Could not update the configuration for $current_shell"
			;;
	esac

	if [ "$path_mode" = no ]; then
		ui_step "PATH" "unchanged"
		ui_note "Add this line to your shell configuration:"
		ui_note "$(code "export PATH=\"$(bin_dir_expr):\$PATH\"")"
	elif [ -n "$path_files" ]; then
		path_changed=1
		ui_step "PATH" "added to $path_files"
	elif [ "$path_present" = 1 ]; then
		path_changed=1
		ui_debug "the shell configuration already adds $bin_dir"
	fi
}

instl_awk_release() {
	cat <<'INSTL_AWK'
# Extracts what the installer needs from a GitHub release API response.
#
# Prints one "tag<TAB>..." line, one "asset<TAB>name<TAB>url<TAB>digest<TAB>size"
# line per asset, and a "message<TAB>..." line when GitHub returned an error.
# Works on any JSON layout (pretty-printed or minified) and runs under mawk,
# gawk, BWK awk and busybox awk. Run it with LC_ALL=C so offsets are bytes.

{ doc = doc $0 "\n" }

function read_string(    out, ch) {
	# pos points at the opening quote.
	out = ""
	pos++
	while (pos <= len) {
		ch = substr(doc, pos, 1)
		if (ch == "\\") {
			pos++
			ch = substr(doc, pos, 1)
			if (ch == "n") ch = " "
			else if (ch == "t") ch = " "
			else if (ch == "r") ch = ""
			else if (ch == "u") { ch = "?"; pos += 4 }
			out = out ch
		} else if (ch == "\"") {
			pos++
			return out
		} else {
			out = out ch
		}
		pos++
	}
	return out
}

function read_primitive(    start, ch) {
	start = pos
	while (pos <= len) {
		ch = substr(doc, pos, 1)
		if (ch == "," || ch == "}" || ch == "]" || ch == " " || ch == "\n" || ch == "\t" || ch == "\r") break
		pos++
	}
	return substr(doc, start, pos - start)
}

function in_asset() {
	return depth == 3 && kind[1] == "o" && key[1] == "assets" && kind[2] == "a" && kind[3] == "o"
}

function take_value(value) {
	if (depth == 1 && kind[1] == "o") {
		if (key[1] == "tag_name") tag = value
		else if (key[1] == "message") message = value
	} else if (in_asset()) {
		if (key[3] == "name") a_name = value
		else if (key[3] == "browser_download_url") a_url = value
		else if (key[3] == "digest") a_digest = value
		else if (key[3] == "size") a_size = value
	}
}

END {
	len = length(doc)
	pos = 1
	depth = 0
	count = 0
	while (pos <= len) {
		c = substr(doc, pos, 1)
		if (c == "{" || c == "[") {
			depth++
			kind[depth] = (c == "{") ? "o" : "a"
			want_key[depth] = (c == "{")
			key[depth] = ""
			if (in_asset()) { a_name = ""; a_url = ""; a_digest = ""; a_size = "" }
			pos++
		} else if (c == "}" || c == "]") {
			if (c == "}" && in_asset() && a_name != "") {
				count++
				assets[count] = "asset\t" a_name "\t" a_url "\t" a_digest "\t" a_size
			}
			depth--
			pos++
		} else if (c == "\"") {
			s = read_string()
			if (kind[depth] == "o" && want_key[depth]) {
				key[depth] = s
				want_key[depth] = 0
			} else {
				take_value(s)
			}
		} else if (c == ",") {
			if (kind[depth] == "o") want_key[depth] = 1
			pos++
		} else if (c == ":" || c == " " || c == "\n" || c == "\t" || c == "\r") {
			pos++
		} else {
			v = read_primitive()
			if (v == "null") v = ""
			take_value(v)
		}
	}
	if (message != "") print "message\t" message
	if (tag != "") print "tag\t" tag
	for (i = 1; i <= count; i++) print assets[i]
}
INSTL_AWK
}

instl_awk_assets() {
	cat <<'INSTL_AWK'
# Release asset rules shared by the installer: picks the asset that fits the
# host and derives command names from file names.
#
# mode=select reads "asset<TAB>name<TAB>url<TAB>digest<TAB>size" lines (the
# output of release.awk) and prints:
#   cand<TAB>score<TAB>name           every asset that fits the host
#   skip<TAB>score<TAB>name           an asset that fits but misses a want term
#   best<TAB>name<TAB>url<TAB>digest<TAB>size<TAB>format<TAB>note
#   sums<TAB>name<TAB>url             checksum file covering the best asset
# Variables: os, arch, libc, avx2, repo, have_unzip, have_xz, have_bzip2,
# have_zstd, and want: comma-separated terms that the asset name must all
# contain, ignoring case (INSTL_MATCH). An empty want matches every asset.
#
# mode=names reads one file path per line and prints "path<TAB>command".
# Variables: repo.
#
# The PowerShell installer ports these rules; keep both in sync.

BEGIN {
	FS = "\t"
	split("linux darwin macos macosx osx mac windows win freebsd netbsd openbsd dragonfly illumos solaris", os_words, " ")
	for (i in os_words) os_word[os_words[i]] = 1

	arch_of["amd64"] = "x86_64"; arch_of["x64"] = "x86_64"; arch_of["64bit"] = "x86_64"
	arch_of["i386"] = "i386"; arch_of["i486"] = "i386"; arch_of["i586"] = "i386"; arch_of["i686"] = "i386"
	arch_of["386"] = "i386"; arch_of["x86"] = "i386"; arch_of["32bit"] = "i386"; arch_of["ia32"] = "i386"
	arch_of["arm64"] = "arm64"
	arch_of["armv7"] = "armv7"; arch_of["armv7l"] = "armv7"; arch_of["armv7hl"] = "armv7"; arch_of["armv7a"] = "armv7"; arch_of["armhf"] = "armv7"
	arch_of["arm"] = "armv6"; arch_of["armv6"] = "armv6"; arch_of["armv6l"] = "armv6"; arch_of["armv6hl"] = "armv6"
	arch_of["armv5"] = "armv5"; arch_of["armv5te"] = "armv5"; arch_of["armel"] = "armv5"
	arch_of["riscv64"] = "riscv64"; arch_of["riscv64gc"] = "riscv64"
	arch_of["ppc64le"] = "ppc64le"; arch_of["ppc64el"] = "ppc64le"; arch_of["powerpc64le"] = "ppc64le"
	arch_of["ppc64"] = "ppc64"; arch_of["s390x"] = "s390x"
	arch_of["loong64"] = "loong64"; arch_of["loongarch64"] = "loong64"
	arch_of["mips"] = "mips"; arch_of["mipsle"] = "mipsle"; arch_of["mipsel"] = "mipsle"
	arch_of["mips64"] = "mips64"; arch_of["mips64le"] = "mips64le"; arch_of["mips64el"] = "mips64le"
	arch_of["universal"] = "universal"; arch_of["all"] = "universal"; arch_of["fat"] = "universal"

	split("debug dbg symbols pdb dsym source sources src", skip_words, " ")
	for (i in skip_words) skip_word[skip_words[i]] = 1

	want_count = split(tolower(want), want_term, ",")

	best_score = -1
	sums_rank = 0
}

# Tests whether a name contains every want term.
function wanted(name,    lc, i) {
	lc = tolower(name)
	for (i = 1; i <= want_count; i++) {
		if (want_term[i] != "" && index(lc, want_term[i]) == 0) return 0
	}
	return 1
}

# Lowercases a name and splits it into tokens on anything that is not a letter
# or digit. Multi-part aliases are rewritten first so "x86_64" does not leave
# a stray "x86" token behind.
function tokenize(name,    s) {
	s = tolower(name)
	gsub(/x86[-_]64/, "amd64", s)
	gsub(/aarch64/, "arm64", s)
	gsub(/64-bit/, "64bit", s)
	gsub(/32-bit/, "32bit", s)
	gsub(/[^a-z0-9]+/, " ", s)
	return split(s, tok, " ")
}

# Maps one token to a canonical OS, or "" when the token names none. Accepts a
# numeric suffix ("linux64", "win32", "macos12"), which may also imply an arch
# through tok_arch.
function token_os(t,    base, suffix) {
	tok_arch = ""
	base = t
	suffix = ""
	if (match(t, /[0-9]+$/)) {
		base = substr(t, 1, RSTART - 1)
		suffix = substr(t, RSTART)
	}
	if (!(base in os_word)) return ""
	if (suffix == "64") tok_arch = "x86_64"
	else if (suffix == "32") tok_arch = "i386"
	else if (suffix != "" && base != "macos" && base != "macosx") return ""
	if (base == "macos" || base == "macosx" || base == "osx" || base == "mac") return "darwin"
	if (base == "win") return "windows"
	return base
}

function is_version(t) {
	return t ~ /^v?[0-9]/
}

function format_of(lc) {
	if (lc ~ /\.(tar\.gz|tgz)$/) return "tar.gz"
	if (lc ~ /\.(tar\.xz|txz)$/) return "tar.xz"
	if (lc ~ /\.(tar\.bz2|tbz2|tbz)$/) return "tar.bz2"
	if (lc ~ /\.(tar\.zst|tzst)$/) return "tar.zst"
	if (lc ~ /\.tar$/) return "tar"
	if (lc ~ /\.zip$/) return "zip"
	if (lc ~ /\.gz$/) return "gz"
	if (lc ~ /\.xz$/) return "xz"
	if (lc ~ /\.exe$/) return "exe"
	if (lc ~ /\.appimage$/) return "appimage"
	if (lc ~ /\.(sha256|sha256sum|sha512|sha512sum|sha1|md5|sig|asc|pem|crt|cert|sbom|spdx|json|jsonl|bundle|txt|md|deb|rpm|apk|msi|msix|pkg|dmg|snap|flatpak|zsync|bsdiff|sh|ps1|bat|cmd|yml|yaml|html|pdf|7z|rar|whl|jar|vsix|patch|diff|so|dylib|dll|sum|sums)$/) return ""
	return "binary"
}

# Score for an archive or binary format on this host, or -1 when the host
# cannot unpack or run it.
function format_score(f) {
	if (os == "windows") {
		if (f == "zip") return 10
		if (f == "exe") return 6
		if (f == "tar.gz") return 8
		return -1
	}
	if (f == "tar.gz" || f == "tar") return 10
	if (f == "tar.xz") return have_xz ? 10 : -1
	if (f == "tar.bz2") return have_bzip2 ? 9 : -1
	if (f == "tar.zst") return have_zstd ? 9 : -1
	if (f == "zip") return have_unzip ? 8 : -1
	if (f == "binary") return 6
	if (f == "gz") return 5
	if (f == "xz") return have_xz ? 5 : -1
	if (f == "appimage") return os == "linux" ? 3 : -1
	return -1
}

# Score for an asset built for asset_arch on this host, or -1 when it cannot
# run here. Sets arch_note when the match relies on emulation or an older
# instruction set.
function arch_score(asset_arch) {
	arch_note = ""
	if (asset_arch == "") return arch == "x86_64" ? 20 : 10
	if (asset_arch == arch) return 100
	if (asset_arch == "universal") return os == "darwin" ? 95 : -1
	if (arch == "arm64" && asset_arch == "x86_64") {
		if (os == "darwin") { arch_note = "rosetta"; return 40 }
		if (os == "windows") { arch_note = "emulation"; return 40 }
	}
	if (arch == "armv7" && asset_arch == "armv6") return 80
	if (arch == "armv7" && asset_arch == "armv5") return 60
	if (arch == "armv6" && asset_arch == "armv5") return 80
	return -1
}

function libc_score(asset_libc) {
	libc_note = ""
	if (os == "windows") return asset_libc == "msvc" ? 5 : 0
	if (os != "linux") return 0
	if (libc == "musl") {
		if (asset_libc == "musl") return 30
		if (asset_libc == "gnu") { libc_note = "glibc build on a musl system"; return 0 }
		return 25
	}
	if (asset_libc == "musl") return 20
	return 30
}

# Rates one asset; returns -1 when it does not fit the host.
function rate(name,    lc, body, n, i, t, asset_os, asset_arch, implied, asset_libc, f, fs, as, score, rest, o) {
	lc = tolower(name)
	f = format_of(lc)
	if (f == "") return -1
	fs = format_score(f)
	if (fs < 0) return -1
	if (f == "exe" && os != "windows") return -1

	# Tokens inside the repo name never describe the platform ("mac-tool").
	body = lc
	if (index(lc, repo) == 1) body = substr(lc, length(repo) + 1)
	n = tokenize(body)
	asset_os = ""
	asset_arch = ""
	implied = 0
	asset_libc = ""
	score = 0
	for (i = 1; i <= n; i++) {
		t = tok[i]
		if (t in skip_word) return -1
		o = token_os(t)
		if (o != "") {
			if (asset_os == "") asset_os = o
			if (tok_arch != "" && asset_arch == "") {
				asset_arch = tok_arch
				implied = 1
			}
			continue
		}
		if (t in arch_of) {
			if (asset_arch == "" || implied) {
				asset_arch = arch_of[t]
				implied = 0
			}
			continue
		}
		if (t ~ /^musl/) asset_libc = "musl"
		else if (t ~ /^gnu/) {
			if (asset_libc == "") asset_libc = "gnu"
		} else if (t == "msvc") asset_libc = "msvc"
		else if (t == "android") return -1
		else if (t == "profile") score -= 50
		else if (t == "baseline") score += avx2 ? -5 : 5
	}
	if (asset_os != os) return -1

	as = arch_score(asset_arch)
	if (as < 0) return -1
	score += as + libc_score(asset_libc) + fs

	# Prefer the plain build: "<repo>-<version|os|arch>..." over variants such
	# as "<repo>-extended-..." or "<repo>-no-web-...".
	if (index(lc, repo) == 1) {
		rest = substr(lc, length(repo) + 1)
		if (rest ~ /^[^a-z0-9]/) {
			gsub(/x86[-_]64/, "amd64", rest)
			gsub(/aarch64/, "arm64", rest)
			sub(/^[^a-z0-9]+/, "", rest)
			sub(/[^a-z0-9].*$/, "", rest)
			if (is_version(rest) || token_os(rest) != "" || (rest in arch_of)) score += 15
		}
	}

	rated_format = f
	rated_note = arch_note != "" ? arch_note : libc_note
	return score
}

# Ranks checksum files: 4 for "<asset>.sha256", 3 for the same without the
# archive extension, 2 for SHA-256 sum lists, 1 for generic checksum lists,
# 0 for anything else. A sum file that names an OS belongs to another asset
# and only counts through ranks 3 and 4.
function sums_rank_of(lc, best_lc,    stem, n, i, t, rank) {
	stem = best_lc
	sub(/\.(tar\.gz|tgz|tar\.xz|txz|tar\.bz2|tbz2|tbz|tar\.zst|tzst|tar|zip|gz|xz|exe)$/, "", stem)
	if (lc == best_lc ".sha256" || lc == best_lc ".sha256sum") return 4
	if (lc == stem ".sha256" || lc == stem ".sha256sum") return 3
	if (lc ~ /\.(sig|asc|pem|bundle|json|sbom|minisig)$/) return 0
	n = tokenize(lc)
	rank = 0
	for (i = 1; i <= n; i++) {
		t = tok[i]
		if (token_os(t) != "") return 0
		if (t == "sha256sums" || t == "sha256sum" || t == "shasums256" || t == "sha256") rank = 2
		else if ((t == "checksums" || t == "checksum" || t == "sums") && rank < 1) rank = 1
	}
	return rank
}

# Command name for a file name. Names that carry a platform get cut before
# their first OS, arch or version token ("yq_linux_amd64" -> "yq",
# "tool_v1.2.0_linux_amd64" -> "tool"); other names stay as they are, so
# "foo-v2" keeps its version.
function command_name(base,    s, lc, out, seg, sep, next_sep, rest, n, i, platform) {
	s = base
	sub(/\.(exe|appimage|AppImage)$/, "", s)
	n = tokenize(s)
	platform = 0
	for (i = 2; i <= n; i++) {
		if (token_os(tok[i]) != "" || (tok[i] in arch_of)) platform = 1
	}
	if (!platform) return s
	out = ""
	sep = ""
	rest = s
	while (rest != "") {
		if (match(rest, /[-_.]/)) {
			seg = substr(rest, 1, RSTART - 1)
			next_sep = substr(rest, RSTART, 1)
			rest = substr(rest, RSTART + 1)
		} else {
			seg = rest
			next_sep = ""
			rest = ""
		}
		lc = tolower(seg)
		if (out != "" && (is_version(lc) || token_os(lc) != "" || (lc in arch_of) || lc == "x86" || lc == "aarch64")) return out
		out = out sep seg
		sep = next_sep
	}
	return out
}

mode == "select" && $1 == "asset" {
	assets++
	a_name[assets] = $2
	a_line[assets] = $2 "\t" $3 "\t" $4 "\t" $5
	a_url[assets] = $3
	s = rate($2)
	if (s < 0) next
	if (!wanted($2)) {
		print "skip\t" s "\t" $2
		next
	}
	print "cand\t" s "\t" $2
	if (s > best_score || s == best_score && (length($2) < length(best_name) || length($2) == length(best_name) && $2 < best_name)) {
		best_score = s
		best_name = $2
		best = a_line[assets] "\t" rated_format "\t" rated_note
	}
}

mode == "names" {
	n = split($0, parts, "/")
	print $0 "\t" command_name(parts[n])
}

END {
	if (mode != "select" || best_score < 0) exit
	print "best\t" best
	best_lc = tolower(best_name)
	for (i = 1; i <= assets; i++) {
		r = sums_rank_of(tolower(a_name[i]), best_lc)
		if (r > sums_rank || r == sums_rank && r > 0 && length(a_name[i]) < length(sums_name)) {
			sums_rank = r
			sums_name = a_name[i]
			sums_url = a_url[i]
		}
	}
	if (sums_rank > 0) print "sums\t" sums_name "\t" sums_url
}
INSTL_AWK
}

# Install flow: resolve, download, unpack, verify, then swap the new files in
# and link the commands. The files unpack into a staging directory while the
# download arrives and its checksum is computed. Every check that can fail
# runs before the swap, so a failed install leaves the previous one alone.

# Derives a command name from a file name ("jq-linux64" -> "jq").
command_name_of() {
	printf '%s\n' "$1" | LC_ALL=C awk -v mode=names -f "$tmp_dir/assets.awk" | cut -f 2
}

unzip_to() {
	if have unzip; then
		unzip -q -o "$1" -d "$2"
	elif have bsdtar; then
		bsdtar -xf "$1" -C "$2"
	elif have busybox && busybox unzip >/dev/null 2>&1; then
		busybox unzip -q -o "$1" -d "$2"
	else
		python3 -m zipfile -e "$1" "$2"
	fi
}

# Tests whether a name can be a command. It becomes a file name in the bin
# directory, a line in the receipt and text on the terminal.
valid_command_name() {
	case "$1" in
		"" | [!A-Za-z0-9_]* | *[!A-Za-z0-9._+-]*) return 1 ;;
	esac
	return 0
}

# Creates the directory the asset unpacks into and sets single_name for an
# asset that is one command instead of an archive. The directory lies in
# $instl_home, where the swap is a rename; unpacked in $tmp_dir, the files
# would be copied across file systems wherever /tmp is one of its own.
prepare_stage() {
	single_name=""
	case "$asset_format" in
		gz | xz) single_name=$(command_name_of "${asset_name%.*}") ;;
		binary | appimage) single_name=$(command_name_of "$asset_name") ;;
	esac
	case "$asset_format" in
		gz | xz | binary | appimage)
			valid_command_name "$single_name" || die "Cannot name a command after $asset_name"
			;;
	esac
	staging_dir=$(staging_path)
	stage="$staging_dir/stage"
	rm -rf "$staging_dir"
	mkdir -p "$stage" || die "Could not write to $(tilde "$instl_home")"
}

# Unpacks the tar archive on stdin into $stage, then reads the input to its
# end: tar stops at the end of the archive, and a writer cut off there would
# leave the download short.
# tar -o: root gets files owned by root, not by the IDs in the archive.
untar() {
	untar_status=0
	case "$asset_format" in
		tar.gz) tar -xzof - -C "$stage" ;;
		tar.xz) xz -dc | tar -xof - -C "$stage" ;;
		tar.bz2) bzip2 -dc | tar -xof - -C "$stage" ;;
		tar.zst) zstd -dc | tar -xof - -C "$stage" ;;
		tar) tar -xof - -C "$stage" ;;
	esac || untar_status=1
	cat >/dev/null
	return "$untar_status"
}

# Downloads a tar archive and unpacks it from the stream, which saves the
# time tar would take after the download. Returns non-zero when any part
# failed; the caller then downloads to a file, which also tells a failed
# download from a broken archive.
stream_asset() {
	rm -f "$tmp_dir/download.failed"
	{ download "$asset_url" - 2>"$tmp_dir/stream.err" || : >"$tmp_dir/download.failed"; } |
		tee "$tmp_dir/asset" | untar 2>>"$tmp_dir/stream.err" || return 1
	[ ! -e "$tmp_dir/download.failed" ] && size_matches "$tmp_dir/asset"
}

# Downloads the asset to $tmp_dir/asset. Sets asset_unpacked=1 when the
# files are in $stage already.
download_asset() {
	archive="$tmp_dir/asset"
	asset_unpacked=0
	case "$asset_format" in
		tar | tar.*)
			# Only a known size proves that the stream arrived whole.
			case "$asset_size" in
				"" | *[!0-9]*) ;;
				*)
					if stream_asset; then
						asset_unpacked=1
						return
					fi
					ui_debug "unpacking from the stream failed, downloading to a file"
					rm -rf "$stage"
					mkdir "$stage"
					;;
			esac
			;;
	esac
	download "$asset_url" "$archive" || die "Could not download $asset_name" "$asset_url"
	size_matches "$archive" || die "The download of $asset_name is incomplete" \
		"received $actual_size of $asset_size bytes" "Run the command again."
}

# Unpacks the asset into $stage, unless the download did so, and sets
# payload_root to the directory that becomes the app directory.
unpack() {
	ui_debug "unpacking $asset_format into $stage"
	if [ "$asset_unpacked" = 0 ]; then
		case "$asset_format" in
			tar | tar.*) untar <"$archive" ;;
			zip) unzip_to "$archive" "$stage" ;;
			gz) gzip -dc "$archive" >"$stage/$single_name" ;;
			xz) xz -dc "$archive" >"$stage/$single_name" ;;
			binary | appimage) cp "$archive" "$stage/$single_name" ;;
			*) false ;;
		esac || die "Could not unpack $asset_name"
	fi

	# Root unpacks with the modes in the archive. Nobody else may write to the
	# files, and none of them runs with the rights of its owner.
	chmod -R go-w,a-s "$stage" 2>/dev/null || true
	# The folder macOS adds to zip files holds no part of the program.
	rm -rf "$stage/__MACOSX"

	# An archive that wraps everything in one folder gets that folder unwrapped.
	payload_root="$stage"
	entries=$(ls -A "$stage")
	case "$entries" in
		"" | *"
"*) ;;
		*) [ -d "$stage/$entries" ] && [ ! -L "$stage/$entries" ] && payload_root="$stage/$entries" ;;
	esac
	return 0
}

is_native_binary() {
	# Unquoted on purpose: the split drops the spacing, which differs per od.
	# shellcheck disable=SC2046
	set -- $(od -An -tx1 -N4 "$1" 2>/dev/null)
	case "${1:-}${2:-}${3:-}${4:-}" in
		7f454c46 | cffaedfe | cefaedfe | feedfacf | feedface | cafebabe) return 0 ;;
	esac
	return 1
}

# Tests whether an executable file starts with a shebang.
is_script() {
	[ "$(dd if="$1" bs=2 count=1 2>/dev/null)" = '#!' ]
}

# Finds the commands in the payload and writes "relative path<TAB>name" lines
# to $tmp_dir/commands.txt, shallowest first. Native binaries win; scripts
# only count when the payload has no binary at all. Reading a file's first
# bytes costs a process, so the files marked executable are read first, and
# the others only when no binary is among those: a zip packed on Windows
# marks nothing.
find_commands() {
	: >"$tmp_dir/commands.txt"
	if [ -n "$single_name" ]; then
		printf '%s\t%s\n' "$single_name" "$single_name" >"$tmp_dir/commands.txt"
		return
	fi
	(cd "$payload_root" && find . -maxdepth 3 -type f) | sed 's|^\./||' |
		awk -F/ '{ print NF "\t" $0 }' | sort -n | cut -f 2- >"$tmp_dir/files.txt"
	: >"$tmp_dir/binaries.txt"
	: >"$tmp_dir/scripts.txt"
	: >"$tmp_dir/plain.txt"
	while IFS= read -r rel; do
		case "$rel" in
			*.so | *.so.* | *.dylib | *.a | *.o | *.class | *.jar | *.dll | *.node | *.wasm) continue ;;
		esac
		if [ ! -x "$payload_root/$rel" ]; then
			printf '%s\n' "$rel" >>"$tmp_dir/plain.txt"
		elif is_native_binary "$payload_root/$rel"; then
			printf '%s\n' "$rel" >>"$tmp_dir/binaries.txt"
		elif is_script "$payload_root/$rel"; then
			# Setup scripts go by their whole name, so "installer-tool" stays.
			case "${rel##*/}" in
				install | install.* | installer | installer.* | uninstall | uninstall.* | uninstaller | uninstaller.* | setup | setup.* | *.bash | *.zsh | *.fish) ;;
				*) printf '%s\n' "$rel" >>"$tmp_dir/scripts.txt" ;;
			esac
		fi
	done <"$tmp_dir/files.txt"
	if [ ! -s "$tmp_dir/binaries.txt" ]; then
		while IFS= read -r rel; do
			if is_native_binary "$payload_root/$rel"; then
				printf '%s\n' "$rel" >>"$tmp_dir/binaries.txt"
			fi
		done <"$tmp_dir/plain.txt"
	fi
	found_list="$tmp_dir/binaries.txt"
	[ -s "$found_list" ] || found_list="$tmp_dir/scripts.txt"
	# The second awk applies the rule of valid_command_name.
	LC_ALL=C awk -v mode=names -f "$tmp_dir/assets.awk" "$found_list" |
		LC_ALL=C awk -F '\t' 'NF == 2 && $2 ~ /^[A-Za-z0-9_][A-Za-z0-9._+-]*$/ && !seen[$2]++' >"$tmp_dir/commands.txt"
	[ -s "$tmp_dir/commands.txt" ] || die "$asset_name contains no executable" \
		"installer.dev links native binaries (or scripts with a shebang) from the release file."
	ui_debug "commands: $(cut -f 2 "$tmp_dir/commands.txt" | tr '\n' ' ')"
}

# Fails when the install directory holds something no install put there.
# INSTL_HOME may point at a directory with other content.
check_app_dir() {
	[ -e "$app_dir" ] || [ -L "$app_dir" ] || return 0
	[ ! -f "$receipt" ] || return 0
	if [ -d "$app_dir" ] && [ -z "$(ls -A "$app_dir" 2>/dev/null)" ]; then
		return 0
	fi
	if [ "${INSTL_FORCE:-0}" = 1 ]; then
		ui_warn "Replacing $(tilde "$app_dir"), which holds no install receipt"
	else
		die "$(tilde "$app_dir") already exists" \
			"Not replaced because it holds no install receipt, so installer.dev did not put it there." \
			"Move it away, or run again with INSTL_FORCE=1 to replace it."
	fi
}

# Fails when a command name is taken by something this install does not own.
check_conflicts() {
	while IFS='	' read -r rel name; do
		target="$bin_dir/$name"
		if [ -d "$target" ] && [ ! -L "$target" ]; then
			die "$(tilde "$target") is a directory" "The command $name cannot be linked there. Move the directory away."
		elif [ -L "$target" ]; then
			link=$(readlink "$target")
			case "$link" in
				"$app_dir"/*) continue ;;
				"$instl_home"/*) owner_hint="it belongs to another installer.dev install ($(printf '%s' "${link#"$instl_home"/}" | cut -d / -f 1-2))" ;;
				*) owner_hint="it links to $link" ;;
			esac
		elif [ -e "$target" ]; then
			owner_hint="it was not installed by installer.dev"
		else
			continue
		fi
		if [ "${INSTL_FORCE:-0}" = 1 ]; then
			ui_warn "Replacing $(tilde "$target"): $owner_hint"
		else
			die "$(tilde "$target") already exists" \
				"Not replaced because $owner_hint." \
				"Remove it, or run again with INSTL_FORCE=1 to replace it."
		fi
	done <"$tmp_dir/commands.txt"
}

links_intact() {
	[ -f "$receipt" ] || return 1
	intact_bin=$(receipt_get "$receipt" bin_dir)
	[ "$intact_bin" = "$bin_dir" ] || return 1
	sed -n 's/^command=//p' "$receipt" >"$tmp_dir/receipt-commands.txt"
	[ -s "$tmp_dir/receipt-commands.txt" ] || return 1
	while IFS= read -r name; do
		# -e follows the link, so the file it points at has to exist.
		[ -L "$bin_dir/$name" ] && [ -e "$bin_dir/$name" ] || return 1
		case "$(readlink "$bin_dir/$name")" in
			"$app_dir"/*) ;;
			*) return 1 ;;
		esac
	done <"$tmp_dir/receipt-commands.txt"
}

# Moves the payload into place and links the commands. The payload gets its
# receipt in the staging directory, on the file system of $instl_home, so the
# swap is two renames and the install directory always holds a whole install.
commit() {
	mkdir -p "$(dirname "$app_dir")" "$bin_dir" || die "Could not create $(tilde "$bin_dir")"
	# The previous receipt names the links that unlink_dropped checks.
	previous_bin=$(receipt_get "$receipt" bin_dir)
	[ -n "$previous_bin" ] || previous_bin=$bin_dir
	: >"$tmp_dir/previous-commands.txt"
	[ ! -f "$receipt" ] || sed -n 's/^command=//p' "$receipt" >"$tmp_dir/previous-commands.txt"
	mv "$payload_root" "$staging_dir/new" || die "Could not write to $(tilde "$instl_home")"
	while IFS='	' read -r rel name; do
		chmod 755 "$staging_dir/new/$rel" || die "Could not make $name executable"
	done <"$tmp_dir/commands.txt"
	{
		printf 'source=%s\n' "$INSTL_ORIGIN/$INSTL_OWNER/$INSTL_REPO"
		printf 'version=%s\n' "$release_tag"
		printf 'asset=%s\n' "$asset_name"
		printf 'installed=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
		printf 'bin_dir=%s\n' "$bin_dir"
		[ -n "$INSTL_VERSION" ] && [ "$INSTL_VERSION" != latest ] && printf 'pinned=true\n'
		[ -n "$INSTL_MATCH" ] && printf 'match=%s\n' "$INSTL_MATCH"
		cut -f 2 "$tmp_dir/commands.txt" | sed 's/^/command=/'
	} >"$staging_dir/new/.instl-receipt" || die "Could not write the install receipt"

	# A signal between the two renames would leave no install behind.
	trap '' HUP INT TERM
	if [ -e "$app_dir" ] || [ -L "$app_dir" ]; then
		mv "$app_dir" "$staging_dir/old" || die "Could not replace $(tilde "$app_dir")"
	fi
	if ! mv "$staging_dir/new" "$app_dir"; then
		if [ -e "$staging_dir/old" ] || [ -L "$staging_dir/old" ]; then
			if ! mv "$staging_dir/old" "$app_dir"; then
				# The marker keeps the cleanup away from the previous install.
				: >"$staging_dir/keep"
				instl_changed=1
				die "Could not move the new files into $(tilde "$app_dir")" \
					"The previous install is in $(tilde "$staging_dir/old")"
			fi
		fi
		die "Could not move the new files into $(tilde "$app_dir")"
	fi
	instl_changed=1
	set_traps
	rm -rf "$staging_dir" || true
	rmdir "${staging_dir%/*}" 2>/dev/null || true

	while IFS='	' read -r rel name; do
		rm -f "$bin_dir/$name" || die "Could not replace $(tilde "$bin_dir/$name")"
		ln -s "$app_dir/$rel" "$bin_dir/$name" || die "Could not link $(tilde "$bin_dir/$name")"
	done <"$tmp_dir/commands.txt"
	unlink_dropped
}

# Removes the links of commands the previous release had and this one lacks,
# so a renamed command leaves no dangling link behind. Such a link points into
# $app_dir and no longer resolves.
unlink_dropped() {
	: >"$tmp_dir/unlinked.txt"
	while IFS= read -r name; do
		target="$previous_bin/$name"
		[ -L "$target" ] && [ ! -e "$target" ] || continue
		case "$(readlink "$target")" in
			"$app_dir"/*)
				rm -f "$target" || die "Could not remove $(tilde "$target")"
				printf '%s\n' "$target" >>"$tmp_dir/unlinked.txt"
				;;
		esac
	done <"$tmp_dir/previous-commands.txt"
}

# Warns when another command of the same name comes first on PATH.
check_shadowing() {
	path_has "$bin_dir" || return 0
	while IFS='	' read -r rel name; do
		first=$(command -v "$name" 2>/dev/null || true)
		if [ -n "$first" ] && [ "$first" != "$bin_dir/$name" ]; then
			ui_warn "$(code "$name") resolves to $(tilde "$first"), which comes before $(tilde "$bin_dir") on PATH"
		fi
	done <"$tmp_dir/commands.txt"
}

describe_platform() {
	printf '%s/%s' "$host_os" "$host_arch"
	[ "$host_libc" = musl ] && printf ' (musl)'
	true
}

command_list() {
	cut -f 2 "$1" | awk 'NR > 1 { printf ", " } { printf "%s", $0 }'
}

# Prints milliseconds since an arbitrary point, or nothing on systems without
# a sub-second clock. GNU date knows %N, macOS has perl, and busybox systems
# have /proc/uptime.
clock_ms() {
	# A date without %N leaves the N in, or prints the ten digits of the
	# seconds alone.
	now=$(date +%s%3N 2>/dev/null || true)
	case "$now" in
		'' | *[!0-9]*) ;;
		?????????????*) printf '%s\n' "$now" && return ;;
	esac
	if [ -r /proc/uptime ]; then
		awk '{ printf "%d\n", $1 * 1000 }' /proc/uptime 2>/dev/null || true
	elif have perl; then
		perl -MTime::HiRes=time -e 'printf "%d\n", time * 1000' 2>/dev/null || true
	fi
}

# Formats the milliseconds between two clock_ms readings ("412ms", "2.3s",
# "1m 5s"), or nothing when either reading is missing.
format_duration() {
	[ -n "$1" ] && [ -n "$2" ] || return 0
	ms=$(($2 - $1))
	[ "$ms" -ge 0 ] || return 0
	if [ "$ms" -lt 1000 ]; then
		printf '%sms' "$ms"
	elif [ "$ms" -lt 60000 ]; then
		printf '%s.%ss' "$((ms / 1000))" "$((ms % 1000 / 100))"
	else
		printf '%sm %ss' "$((ms / 60000))" "$((ms % 60000 / 1000))"
	fi
}

# Ends the output: finish <duration, may be empty>
finish() {
	ui_bar
	first_command=$(head -n 1 "$tmp_dir/commands.txt" | cut -f 2)
	done_text="Done${1:+ in $1}."
	if [ "$path_changed" = 1 ]; then
		ui_end "$done_text Open a new terminal, then run $(cmd "$first_command")"
	elif path_has "$bin_dir"; then
		ui_end "$done_text Run $(cmd "$first_command") to get started"
	else
		ui_end "$done_text Run $(cmd "$(tilde "$bin_dir")/$first_command") or add the directory to PATH"
	fi
}

# Installs the release of $INSTL_OWNER/$INSTL_REPO into $app_dir: look up,
# download, verify, unpack, link. Sets install_result to current, installed
# or upgraded; the caller reports the outcome.
install_release() {
	fetch_release
	choose_asset
	pinned=""
	[ -n "$INSTL_VERSION" ] && [ "$INSTL_VERSION" != latest ] && pinned=" $(dim pinned)"
	ui_step "Release" "$(em "$release_tag")$pinned $(dim "$g_dot $(describe_platform)")"
	case "$asset_note" in
		rosetta) ui_note "No native Apple silicon build; the x86_64 build runs under Rosetta 2" ;;
		emulation) ui_note "No native ARM64 build; the x64 build runs under emulation" ;;
		"") ;;
		*) ui_note "$asset_note" ;;
	esac

	previous_version=$(receipt_get "$receipt" version)
	if [ "${INSTL_FORCE:-0}" != 1 ] && [ "$previous_version" = "$release_tag" ] &&
		[ "$(receipt_get "$receipt" asset)" = "$asset_name" ] &&
		[ "$(receipt_get "$receipt" match)" = "$INSTL_MATCH" ] && links_intact; then
		sed -n 's/^command=//p' "$receipt" | sed 's/^/x	/' >"$tmp_dir/commands.txt"
		install_result=current
		return
	fi

	check_app_dir
	prepare_stage
	prepare_verify
	ui_wait "Downloading $asset_name"
	download_asset
	start_hash
	size_text=$(human_size "$asset_size")
	ui_step "Downloaded" "$asset_name${size_text:+ $(dim "$g_dot $size_text")}"
	unpack
	verify_asset

	find_commands
	check_conflicts
	commit

	install_result=installed
	if [ -n "$previous_version" ] && [ "$previous_version" != "$release_tag" ]; then
		install_result=upgraded
	fi
}

# Writes the awk programs that release lookups and file choice run with.
write_awk() {
	instl_awk_release >"$tmp_dir/release.awk"
	instl_awk_assets >"$tmp_dir/assets.awk"
}

# Update flow: finds every install under $instl_home by its receipt and
# installs the latest release of each, one subshell per install, so a failure
# stops only that install. Pinned installs keep their version, and every
# install keeps the file match it was installed with.

# The owner/repo a receipt came from, with its original case, from the
# source line ("source=https://installer.dev/Owner/Repo").
receipt_repo() {
	receipt_get "$1" source | LC_ALL=C awk -F / 'NF >= 2 && is_name($(NF - 1)) && is_name($NF) { print $(NF - 1) "/" $NF }
		function is_name(s) { return s ~ /^[A-Za-z0-9._-]+$/ }'
}

# One result line per install: update_line <glyph> <text>
update_line() {
	ui_settle
	printf '%s  %s%s\n' "$1" "$ui_scope" "$2" >&2
}

# Updates one install. Runs in a subshell: die ends only that subshell.
# update_one <owner/repo> <app dir> <index>
update_one() {
	instl_batch=1
	# The name goes into the API path. A receipt without a usable source line
	# leaves the directory name, which can be anything.
	case "$1" in
		*[!A-Za-z0-9._/-]* | */*/*) die "Not a GitHub repository: $1" ;;
	esac
	INSTL_OWNER=${1%%/*}
	INSTL_REPO=${1#*/}
	INSTL_SLUG=$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]')
	INSTL_VERSION=""
	app_dir=$2
	receipt="$app_dir/.instl-receipt"
	INSTL_MATCH=$(receipt_get "$receipt" match)
	receipt_bin=$(receipt_get "$receipt" bin_dir)
	[ -n "$receipt_bin" ] && bin_dir=$receipt_bin
	tmp_dir="$update_tmp/$3"
	mkdir "$tmp_dir"
	write_awk

	install_release
	case "$install_result" in
		current) update_line "${c_green}${g_step}${c_reset}" "$(dim "$release_tag $g_dot up to date")" ;;
		upgraded) update_line "${c_green}${g_step}${c_reset}" "$previous_version $g_arrow $(em "$release_tag")" ;;
		*) update_line "${c_green}${g_step}${c_reset}" "$(em "$release_tag") $(dim "$g_dot reinstalled")" ;;
	esac
	printf '%s\n' "$install_result" >>"$update_tmp/results"
}

# Joins the non-zero counts: "2 updated, 1 up to date".
update_summary() {
	summary=""
	for update_part in "$1 updated" "$2 up to date" "$3 pinned" "$4 failed"; do
		case "$update_part" in
			0\ *) ;;
			*) summary="${summary:+$summary, }$update_part" ;;
		esac
	done
	printf '%s' "$summary"
}

main() {
	ui_init
	ui_header "${c_bold}update${c_reset} $(dim "every install")"
	detect_host
	detect_tools
	resolve_paths
	make_temp_dir
	update_tmp=$tmp_dir

	: >"$update_tmp/installs"
	# The second pattern finds repositories such as ".github".
	for found in "$instl_home"/*/*/.instl-receipt "$instl_home"/*/.[!.]*/.instl-receipt; do
		[ -f "$found" ] || continue
		found_dir=${found%/.instl-receipt}
		found_repo=$(receipt_repo "$found")
		[ -n "$found_repo" ] || found_repo=${found_dir#"$instl_home"/}
		printf '%s\t%s\n' "$found_repo" "$found_dir" >>"$update_tmp/installs"
	done
	install_count=$(wc -l <"$update_tmp/installs" | tr -d ' ')
	if [ "$install_count" = 0 ]; then
		ui_end "Nothing to update, $(tilde "$instl_home") holds no installs"
		return
	fi
	[ "$install_count" = 1 ] && install_noun=install || install_noun=installs
	ui_step "Found" "$install_count $install_noun $(dim "in $(tilde "$instl_home")")"
	ui_bar

	width=$(cut -f 1 "$update_tmp/installs" | awk '{ if (length($0) > w) w = length($0) } END { print w }')
	: >"$update_tmp/results"
	ui_quiet=1
	pinned_count=0
	failed=0
	index=0
	while IFS='	' read -r repo dir <&3; do
		index=$((index + 1))
		# shellcheck disable=SC2059 # The format carries the column width.
		ui_scope="$(printf "%-${width}s" "$repo")  "
		if [ "$(receipt_get "$dir/.instl-receipt" pinned)" = true ]; then
			update_line "${c_dim}${g_step}${c_reset}" "$(dim "$(receipt_get "$dir/.instl-receipt" version) $g_dot pinned")"
			pinned_count=$((pinned_count + 1))
			continue
		fi
		# set -e is off for the subshell's status, then back on inside it.
		set +e
		(
			set -e
			update_one "$repo" "$dir" "$index"
		)
		update_status=$?
		set -e
		[ "$update_status" = 0 ] || failed=$((failed + 1))
	done 3<"$update_tmp/installs"
	ui_scope=""
	ui_quiet=0

	updated=$(grep -c -v '^current$' "$update_tmp/results" || true)
	current=$(grep -c '^current$' "$update_tmp/results" || true)
	ui_bar
	if [ "$failed" -gt 0 ]; then
		ui_end "${c_red}$(update_summary "$updated" "$current" "$pinned_count" "$failed")${c_reset}"
		exit 1
	fi
	ui_end "Done. $(update_summary "$updated" "$current" "$pinned_count" 0)"
}

main "$@"
