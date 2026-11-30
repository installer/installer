# Install flow: resolve, download, verify, unpack, then swap the new files in
# and link the commands. Every check that can fail runs before the first
# change on disk.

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

# Unpacks the asset into $tmp_dir/stage and sets payload_root to the
# directory that becomes the app directory.
unpack() {
	stage="$tmp_dir/stage"
	mkdir "$stage"
	archive="$tmp_dir/$asset_name"
	single_name=""
	case "$asset_format" in
		gz | xz) single_name=$(command_name_of "${asset_name%.*}") ;;
		binary | appimage) single_name=$(command_name_of "$asset_name") ;;
	esac
	ui_debug "unpacking $asset_format into $stage"
	case "$asset_format" in
		tar.gz) tar -xzf "$archive" -C "$stage" ;;
		tar.xz) xz -dc "$archive" | tar -xf - -C "$stage" ;;
		tar.bz2) bzip2 -dc "$archive" | tar -xf - -C "$stage" ;;
		tar.zst) zstd -dc "$archive" | tar -xf - -C "$stage" ;;
		tar) tar -xf "$archive" -C "$stage" ;;
		zip) unzip_to "$archive" "$stage" ;;
		gz) gzip -dc "$archive" >"$stage/$single_name" ;;
		xz) xz -dc "$archive" >"$stage/$single_name" ;;
		binary | appimage) cp "$archive" "$stage/$single_name" ;;
		*) false ;;
	esac || die "Could not unpack $asset_name"

	# An archive that wraps everything in one folder gets that folder unwrapped.
	payload_root="$stage"
	entries=$(ls -A "$stage")
	if [ -n "$entries" ] && [ "$(printf '%s\n' "$entries" | wc -l | tr -d ' ')" = 1 ] && [ -d "$stage/$entries" ]; then
		payload_root="$stage/$entries"
	fi
}

is_native_binary() {
	magic=$(od -An -tx1 -N4 "$1" 2>/dev/null | tr -d ' \n')
	case "$magic" in
		7f454c46 | cffaedfe | cefaedfe | feedfacf | feedface | cafebabe) return 0 ;;
	esac
	return 1
}

is_script() {
	[ -x "$1" ] && [ "$(dd if="$1" bs=2 count=1 2>/dev/null)" = '#!' ]
}

# Finds the commands in the payload and writes "relative path<TAB>name" lines
# to $tmp_dir/commands.txt, shallowest first. Native binaries win; scripts
# only count when the payload has no binary at all.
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
	while IFS= read -r rel; do
		case "$rel" in
			*.so | *.so.* | *.dylib | *.a | *.o | *.class | *.jar | *.dll | *.node | *.wasm) continue ;;
		esac
		if is_native_binary "$payload_root/$rel"; then
			printf '%s\n' "$rel" >>"$tmp_dir/binaries.txt"
		elif is_script "$payload_root/$rel"; then
			case "$(basename "$rel")" in
				install* | uninstall* | setup* | *.bash | *.zsh | *.fish) ;;
				*) printf '%s\n' "$rel" >>"$tmp_dir/scripts.txt" ;;
			esac
		fi
	done <"$tmp_dir/files.txt"
	found_list="$tmp_dir/binaries.txt"
	[ -s "$found_list" ] || found_list="$tmp_dir/scripts.txt"
	LC_ALL=C awk -v mode=names -f "$tmp_dir/assets.awk" "$found_list" |
		awk -F '\t' '!seen[$2]++' >"$tmp_dir/commands.txt"
	[ -s "$tmp_dir/commands.txt" ] || die "$asset_name contains no executable" \
		"instl.sh links native binaries (or scripts with a shebang) from the release file."
	ui_debug "commands: $(cut -f 2 "$tmp_dir/commands.txt" | tr '\n' ' ')"
}

# Fails when a command name is taken by something this install does not own.
check_conflicts() {
	while IFS='	' read -r rel name; do
		target="$bin_dir/$name"
		if [ -L "$target" ]; then
			link=$(readlink "$target")
			case "$link" in
				"$app_dir"/* | "$legacy_dir"/*) continue ;;
				"$instl_home"/*) owner_hint="it belongs to another instl.sh install ($(printf '%s' "${link#"$instl_home"/}" | cut -d / -f 1-2))" ;;
				*) owner_hint="it links to $link" ;;
			esac
		elif [ -e "$target" ]; then
			owner_hint="it was not installed by instl.sh"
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
		[ -L "$bin_dir/$name" ] || return 1
		case "$(readlink "$bin_dir/$name")" in
			"$app_dir"/*) ;;
			*) return 1 ;;
		esac
	done <"$tmp_dir/receipt-commands.txt"
}

# Moves the payload into place and links the commands.
commit() {
	mkdir -p "$(dirname "$app_dir")" "$bin_dir" || die "Could not create $(tilde "$bin_dir")"
	previous_version=$(receipt_get "$receipt" version)
	next_dir="$app_dir.new.$$"
	rm -rf "$next_dir"
	mv "$payload_root" "$next_dir" || die "Could not write to $(tilde "$instl_home")"
	instl_changed=1
	rm -rf "$app_dir"
	mv "$next_dir" "$app_dir" || die "Could not move the new files into $(tilde "$app_dir")"

	while IFS='	' read -r rel name; do
		chmod 755 "$app_dir/$rel"
		rm -f "$bin_dir/$name"
		ln -s "$app_dir/$rel" "$bin_dir/$name" || die "Could not link $(tilde "$bin_dir/$name")"
	done <"$tmp_dir/commands.txt"

	{
		printf 'source=%s\n' "$INSTL_ORIGIN/$INSTL_OWNER/$INSTL_REPO"
		printf 'version=%s\n' "$release_tag"
		printf 'asset=%s\n' "$asset_name"
		printf 'installed=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
		printf 'bin_dir=%s\n' "$bin_dir"
		cut -f 2 "$tmp_dir/commands.txt" | sed 's/^/command=/'
	} >"$receipt"
}

# Removes what the previous generation of instl.sh left for this repo.
remove_legacy_install() {
	[ -d "$legacy_dir" ] || return 0
	for link in "$HOME/.local/bin"/*; do
		[ -L "$link" ] || continue
		case "$(readlink "$link")" in
			"$legacy_dir"/*) rm -f "$link" ;;
		esac
	done
	rm -rf "$legacy_dir"
	rmdir "$HOME/.local/bin/.instl" 2>/dev/null || true
	ui_note "Removed the old install in $(tilde "$legacy_dir")"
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

finish() {
	ui_bar
	first_command=$(head -n 1 "$tmp_dir/commands.txt" | cut -f 2)
	if [ "$path_changed" = 1 ]; then
		ui_end "Done. Open a new terminal, then run $(code "$first_command")"
	elif path_has "$bin_dir"; then
		ui_end "Done. Run $(code "$first_command") to get started"
	else
		ui_end "Done. Run $(code "$(tilde "$bin_dir")/$first_command") or add the directory to PATH"
	fi
}

main() {
	ui_init
	ui_header "${c_bold}$INSTL_OWNER/$INSTL_REPO${c_reset}"
	detect_host
	detect_tools
	resolve_paths
	make_temp_dir
	instl_awk_release >"$tmp_dir/release.awk"
	instl_awk_assets >"$tmp_dir/assets.awk"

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

	if [ "${INSTL_FORCE:-0}" != 1 ] && [ "$(receipt_get "$receipt" version)" = "$release_tag" ] &&
		[ "$(receipt_get "$receipt" asset)" = "$asset_name" ] && links_intact; then
		sed -n 's/^command=//p' "$receipt" | sed 's/^/x	/' >"$tmp_dir/commands.txt"
		ui_step "Installed" "$release_tag is already installed $(dim "$g_dot set INSTL_FORCE=1 to reinstall")"
		setup_path
		finish
		return
	fi

	ui_wait "Downloading $asset_name"
	download "$asset_url" "$tmp_dir/$asset_name" || die "Could not download $asset_name" "$asset_url"
	size_text=$(human_size "$asset_size")
	ui_step "Downloaded" "$asset_name${size_text:+ $(dim "$g_dot $size_text")}"
	verify_asset "$tmp_dir/$asset_name"

	unpack
	find_commands
	check_conflicts
	commit

	if [ -n "$previous_version" ] && [ "$previous_version" != "$release_tag" ]; then
		ui_step "Upgraded" "$previous_version $g_arrow $release_tag $(dim "$g_dot $(tilde "$app_dir")")"
	else
		ui_step "Installed" "$(tilde "$app_dir")"
	fi
	label="Linked"
	while IFS='	' read -r rel name; do
		ui_step "$label" "$(code "$name") $(dim "$g_arrow $(tilde "$bin_dir/$name")")"
		label=""
	done <"$tmp_dir/commands.txt"
	remove_legacy_install

	setup_path
	check_shadowing
	finish
}
