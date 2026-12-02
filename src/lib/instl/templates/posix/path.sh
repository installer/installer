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
