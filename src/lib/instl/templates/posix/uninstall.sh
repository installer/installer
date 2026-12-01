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
