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
