# Install entry point: installs one repository and sets up PATH.

main() {
	# The duration on the last line covers the install itself, not the PATH
	# prompt that may follow it.
	instl_start=$(clock_ms)
	ui_init
	ui_header "${c_bold}$INSTL_OWNER/$INSTL_REPO${c_reset}"
	detect_host
	detect_tools
	resolve_paths
	make_temp_dir
	write_awk
	install_release

	case "$install_result" in
		current)
			ui_step "Installed" "$release_tag is already installed $(dim "$g_dot set INSTL_FORCE=1 to reinstall")"
			took=$(format_duration "$instl_start" "$(clock_ms)")
			setup_path
			finish "$took"
			return
			;;
		upgraded) ui_step "Upgraded" "$previous_version $g_arrow $release_tag $(dim "$g_dot $(tilde "$app_dir")")" ;;
		*) ui_step "Installed" "$(tilde "$app_dir")" ;;
	esac
	label="Linked"
	while IFS='	' read -r rel name; do
		ui_step "$label" "$(code "$name") $(dim "$g_arrow $(tilde "$bin_dir/$name")")"
		label=""
	done <"$tmp_dir/commands.txt"
	while IFS= read -r target; do
		ui_step "Removed" "$(tilde "$target") $(dim "$g_dot not in $release_tag")"
	done <"$tmp_dir/unlinked.txt"
	took=$(format_duration "$instl_start" "$(clock_ms)")

	setup_path
	check_shadowing
	finish "$took"
}
