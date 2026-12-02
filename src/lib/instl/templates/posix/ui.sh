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
