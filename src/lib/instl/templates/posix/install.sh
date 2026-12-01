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
		"installer.dev links native binaries (or scripts with a shebang) from the release file."
	ui_debug "commands: $(cut -f 2 "$tmp_dir/commands.txt" | tr '\n' ' ')"
}

# Fails when a command name is taken by something this install does not own.
check_conflicts() {
	while IFS='	' read -r rel name; do
		target="$bin_dir/$name"
		if [ -L "$target" ]; then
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
		[ -n "$INSTL_VERSION" ] && [ "$INSTL_VERSION" != latest ] && printf 'pinned=true\n'
		cut -f 2 "$tmp_dir/commands.txt" | sed 's/^/command=/'
	} >"$receipt"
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
	now=$(date +%s%3N 2>/dev/null || true)
	case "$now" in
		'' | *[!0-9]*) ;;
		*) printf '%s\n' "$now" && return ;;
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
		ui_end "$done_text Open a new terminal, then run $(code "$first_command")"
	elif path_has "$bin_dir"; then
		ui_end "$done_text Run $(code "$first_command") to get started"
	else
		ui_end "$done_text Run $(code "$(tilde "$bin_dir")/$first_command") or add the directory to PATH"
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
		[ "$(receipt_get "$receipt" asset)" = "$asset_name" ] && links_intact; then
		sed -n 's/^command=//p' "$receipt" | sed 's/^/x	/' >"$tmp_dir/commands.txt"
		install_result=current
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
