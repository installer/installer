#!/bin/sh
# ------------------------------------------------------------------
#    _ _  _ ____ ___ ____ _    _    ____ ____  ___  ____ _  _
#    | |\ | [__   |  |__| |    |    |___ |__/  |  \ |___ |  |
#    | | \| ___]  |  |  | |___ |___ |___ |  \ .|__/ |___  \/
#
#    Install scripts for GitHub releases      https://installer.dev
# ------------------------------------------------------------------
#
# Uninstaller for github.com/installer/demo
#
#   curl -fsSL https://un.installer.dev/installer/demo/install.sh | sh
#
# This script removes installer/demo from your home directory.
# It needs no sudo and touches nothing outside your user account.
#
# Docs:   https://installer.dev/docs
# Source: https://github.com/installer/installer
#
# installer.dev is not affiliated with the maintainers of installer/demo
# and is not responsible for their software.
# Terms: https://installer.dev/terms
#
# Version: 0000000 - 2000-01-01-000000

[ -n "${ZSH_VERSION:-}" ] && emulate sh
set -eu

INSTL_OWNER='installer'
INSTL_REPO='demo'
INSTL_SLUG='installer/demo'
INSTL_VERSION="${INSTL_VERSION:-}"
INSTL_VERBOSE="${INSTL_VERBOSE:-0}"
instl_windows_command='irm https://un.installer.dev/installer/demo/install.ps1 | iex'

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

# Uninstall flow: removes the command links and the app directory. PATH lines
# stay, since other installs share the same bin directory.

main() {
	ui_init
	ui_header "${c_bold}$INSTL_OWNER/$INSTL_REPO${c_reset} $(dim uninstall)"
	resolve_paths
	make_temp_dir

	# INSTL_HOME may point at a directory with other content. Only a directory
	# with a receipt is an install.
	if [ -d "$app_dir" ] && [ ! -f "$receipt" ] && [ -n "$(ls -A "$app_dir" 2>/dev/null)" ]; then
		die "$(tilde "$app_dir") is not an installer.dev install" \
			"It holds no install receipt, so it was left alone. Remove it yourself if it should go."
	fi

	removed=0
	if [ -f "$receipt" ]; then
		receipt_bin=$(receipt_get "$receipt" bin_dir)
		[ -n "$receipt_bin" ] || receipt_bin=$bin_dir
		sed -n 's/^command=//p' "$receipt" >"$tmp_dir/commands"
		while IFS= read -r name; do
			target="$receipt_bin/$name"
			[ -L "$target" ] || continue
			case "$(readlink "$target")" in
				"$app_dir"/*)
					rm -f "$target" || die "Could not remove $(tilde "$target")"
					instl_changed=1
					ui_step "Removed" "$(tilde "$target")"
					;;
			esac
		done <"$tmp_dir/commands"
	fi

	if [ -d "$app_dir" ]; then
		version=$(receipt_get "$receipt" version)
		instl_changed=1
		rm -rf "$app_dir" || die "Could not remove $(tilde "$app_dir")"
		rmdir "$(dirname "$app_dir")" 2>/dev/null || true
		ui_step "Removed" "$(tilde "$app_dir")${version:+ $(dim "$g_dot $version")}"
		removed=1
	fi

	ui_bar
	if [ "$removed" = 1 ]; then
		ui_end "Done. Lines marked $(code "# added by installer.dev") in your shell configuration stay, other installs use them"
	else
		ui_end "$INSTL_OWNER/$INSTL_REPO is not installed in $(tilde "$instl_home")"
	fi
}

main "$@"
