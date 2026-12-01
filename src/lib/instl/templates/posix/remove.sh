# Remove flow: removes every install under $instl_home, the command links
# that point into it, the instl directory itself once it is empty, and the
# PATH lines the install scripts added to shell files. It lists all of it and
# asks first.

# Installs before the move to installer.dev wrote the second marker.
rc_marker="# added by installer.dev"
rc_marker_legacy="# added by instl.sh"

# Shell files the install scripts may have added a PATH line to, one per line.
rc_candidates() {
	printf '%s\n' "$HOME/.bashrc" "$HOME/.bash_profile" "$HOME/.profile" \
		"${ZDOTDIR:-$HOME}/.zshrc" "$HOME/.tcshrc" "$HOME/.cshrc" \
		"${XDG_CONFIG_HOME:-$HOME/.config}/fish/conf.d/instl.fish" \
		"${XDG_CONFIG_HOME:-$HOME/.config}/nushell/autoload/instl.nu"
	if have nu; then
		# shellcheck disable=SC2016 # nushell expression, not shell.
		nu_dir=$(nu --no-config-file --commands '$nu.user-autoload-dirs | first' 2>/dev/null || true)
		[ -n "$nu_dir" ] && printf '%s\n' "$nu_dir/instl.nu"
	fi
	if have pwsh; then
		# shellcheck disable=SC2016 # PowerShell expression, not shell.
		pwsh -NoProfile -NonInteractive -Command '$PROFILE.CurrentUserAllHosts' 2>/dev/null || true
	fi
}

# Prints a file without the marked PATH blocks: the marker, the line after it
# when that line sets PATH, and the blank line the install put before them.
strip_marked() {
	awk -v marker="$rc_marker" -v legacy="$rc_marker_legacy" '
		skip { skip = 0; if (tolower($0) ~ /path/) next }
		$0 == marker || $0 == legacy { blank = 0; skip = 1; next }
		{ if (blank) print ""; blank = 0 }
		$0 == "" { blank = 1; next }
		{ print }
		END { if (blank) print "" }
	' "$1"
}

# Command links in a directory that point into $instl_home.
instl_links() {
	[ -d "$1" ] || return 0
	for link in "$1"/* "$1"/.[!.]*; do
		[ -L "$link" ] || continue
		case "$(readlink "$link")" in
			"$instl_home"/*) printf '%s\n' "$link" ;;
		esac
	done
}

# Collects what there is to remove into files under $tmp_dir.
survey() {
	: >"$tmp_dir/installs"
	: >"$tmp_dir/bin_dirs"
	printf '%s\n' "$bin_dir" >>"$tmp_dir/bin_dirs"
	# The second pattern finds repositories such as ".github".
	for found in "$instl_home"/*/*/.instl-receipt "$instl_home"/*/.[!.]*/.instl-receipt; do
		[ -f "$found" ] || continue
		found_dir=${found%/.instl-receipt}
		printf '%s\t%s\n' "${found_dir#"$instl_home"/}" "$(receipt_get "$found" version)" >>"$tmp_dir/installs"
		found_bin=$(receipt_get "$found" bin_dir)
		[ -n "$found_bin" ] && printf '%s\n' "$found_bin" >>"$tmp_dir/bin_dirs"
	done

	: >"$tmp_dir/links"
	sort -u "$tmp_dir/bin_dirs" | while IFS= read -r dir; do
		instl_links "$dir"
	done >"$tmp_dir/links"

	: >"$tmp_dir/rc_files"
	rc_candidates | awk '!seen[$0]++' | while IFS= read -r file; do
		[ -f "$file" ] && grep -qxF -e "$rc_marker" -e "$rc_marker_legacy" "$file" && printf '%s\n' "$file"
	done >"$tmp_dir/rc_files" || true
}

# Removes the staging directory, the owner directories that are empty and
# $instl_home when it is empty. INSTL_HOME may point at a directory with
# other content, and that content stays.
prune_home() {
	[ -d "$instl_home" ] || return 0
	rm -rf "$instl_home/.staging"
	for owner_dir in "$instl_home"/*/; do
		rmdir "$owner_dir" 2>/dev/null || true
	done
	rmdir "$instl_home" 2>/dev/null || true
}

# Lists the files of a list on one line, home directory shortened.
tilde_list() {
	while IFS= read -r item; do
		tilde "$item"
		printf '\n'
	done <"$1" | awk 'NR > 1 { printf ", " } { printf "%s", $0 }'
}

count_lines() {
	wc -l <"$1" | tr -d ' '
}

# Asks before anything is removed. Without a terminal, INSTL_YES=1 stands in
# for the answer.
confirm_removal() {
	[ "${INSTL_YES:-0}" = 1 ] && return 0
	if ! can_prompt; then
		die "Nothing removed without a confirmation" \
			"Run the command in a terminal to answer the question, or set INSTL_YES=1 to remove without asking."
	fi
	ui_print "${c_green}${g_head}${c_reset}  Remove all of this?"
	printf '%s  [y/N]: ' "${c_dim}${g_bar}${c_reset}" >&2
	answer=""
	read -r answer </dev/tty || answer=""
	case "$answer" in
		y | Y | yes | Yes | YES) return 0 ;;
	esac
	ui_bar
	ui_end "Nothing was changed"
	exit 0
}

main() {
	ui_init
	ui_header "${c_bold}remove${c_reset} $(dim "everything")"
	resolve_paths
	make_temp_dir
	survey

	install_count=$(count_lines "$tmp_dir/installs")
	link_count=$(count_lines "$tmp_dir/links")
	rc_count=$(count_lines "$tmp_dir/rc_files")
	if [ "$install_count" = 0 ] && [ "$link_count" = 0 ] && [ "$rc_count" = 0 ]; then
		prune_home
		ui_end "Nothing to remove, installer.dev installed nothing for this user"
		return
	fi

	[ "$install_count" = 1 ] && install_noun=install || install_noun=installs
	ui_step "Installs" "$install_count $install_noun $(dim "in $(tilde "$instl_home")")"
	while IFS='	' read -r slug version; do
		ui_note "$slug${version:+ $(dim "$g_dot $version")}"
	done <"$tmp_dir/installs"
	if [ "$link_count" -gt 0 ]; then
		[ "$link_count" = 1 ] && link_noun="link" || link_noun="links"
		sed 's|/[^/]*$||' "$tmp_dir/links" | sort -u >"$tmp_dir/link_dirs"
		ui_step "Commands" "$link_count $link_noun $(dim "in $(tilde_list "$tmp_dir/link_dirs")")"
	fi
	if [ "$rc_count" -gt 0 ]; then
		ui_step "PATH lines" "$(tilde_list "$tmp_dir/rc_files")"
		ui_note "$(dim "Other commands in $(tilde "$bin_dir") drop off PATH too")"
	fi
	ui_bar
	confirm_removal

	instl_changed=1
	while IFS= read -r link; do
		rm -f "$link" || die "Could not remove $(tilde "$link")"
	done <"$tmp_dir/links"
	[ "$link_count" -gt 0 ] && ui_step "Unlinked" "$link_count $link_noun"

	while IFS='	' read -r slug version; do
		rm -rf "${instl_home:?}/$slug" || die "Could not remove $(tilde "$instl_home/$slug")"
	done <"$tmp_dir/installs"
	prune_home
	if [ ! -e "$instl_home" ]; then
		ui_step "Removed" "$(tilde "$instl_home")"
	elif [ "$install_count" -gt 0 ]; then
		ui_step "Removed" "$install_count $install_noun"
		ui_note "$(tilde "$instl_home") stays, it holds files that installer.dev did not install"
	fi

	while IFS= read -r file; do
		strip_marked "$file" >"$tmp_dir/stripped" || die "Could not read $(tilde "$file")"
		case "$(basename "$file")" in
			instl.fish | instl.nu)
				# These files hold nothing but the PATH line.
				if ! grep -q '[^[:space:]]' "$tmp_dir/stripped"; then
					rm -f "$file"
					continue
				fi
				;;
		esac
		# cat keeps the file's permissions and writes through symlinks.
		cat "$tmp_dir/stripped" >"$file" || die "Could not write $(tilde "$file")"
	done <"$tmp_dir/rc_files"
	[ "$rc_count" -gt 0 ] && ui_step "PATH" "removed from $(tilde_list "$tmp_dir/rc_files")"

	ui_bar
	if [ "$rc_count" -gt 0 ]; then
		ui_end "Done. Open a new terminal for the PATH change"
	else
		ui_end "Done. installer.dev left nothing behind"
	fi
}
