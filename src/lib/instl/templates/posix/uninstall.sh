# Uninstall flow: removes the command links, the app directory and anything
# the previous generation of instl.sh left behind. PATH lines stay, since
# other installs share the same bin directory.

main() {
	ui_init
	ui_header "${c_bold}$INSTL_OWNER/$INSTL_REPO${c_reset} $(dim uninstall)"
	resolve_paths

	removed=0
	if [ -f "$receipt" ]; then
		receipt_bin=$(receipt_get "$receipt" bin_dir)
		[ -n "$receipt_bin" ] || receipt_bin=$bin_dir
		sed -n 's/^command=//p' "$receipt" >"$receipt.commands"
		while IFS= read -r name; do
			target="$receipt_bin/$name"
			[ -L "$target" ] || continue
			case "$(readlink "$target")" in
				"$app_dir"/*)
					rm -f "$target"
					instl_changed=1
					ui_step "Removed" "$(tilde "$target")"
					;;
			esac
		done <"$receipt.commands"
	fi

	if [ -d "$app_dir" ]; then
		version=$(receipt_get "$receipt" version)
		rm -rf "$app_dir"
		instl_changed=1
		rmdir "$(dirname "$app_dir")" 2>/dev/null || true
		ui_step "Removed" "$(tilde "$app_dir")${version:+ $(dim "$g_dot $version")}"
		removed=1
	fi

	if [ -d "$legacy_dir" ]; then
		for link in "$HOME/.local/bin"/*; do
			[ -L "$link" ] || continue
			case "$(readlink "$link")" in
				"$legacy_dir"/*)
					rm -f "$link"
					ui_step "Removed" "$(tilde "$link")"
					;;
			esac
		done
		rm -rf "$legacy_dir"
		rmdir "$HOME/.local/bin/.instl" 2>/dev/null || true
		ui_step "Removed" "$(tilde "$legacy_dir")"
		removed=1
	fi

	ui_bar
	if [ "$removed" = 1 ]; then
		ui_end "Done. Lines marked $(code "# added by instl.sh") in your shell configuration stay, other installs use them"
	else
		ui_end "$INSTL_OWNER/$INSTL_REPO is not installed in $(tilde "$instl_home")"
	fi
}
