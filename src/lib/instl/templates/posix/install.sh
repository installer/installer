# Install flow: resolve, download, unpack, verify, then swap the new files in
# and link the commands. The files unpack into a staging directory while the
# download arrives and its checksum is computed. Every check that can fail
# runs before the swap, so a failed install leaves the previous one alone.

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

# Tests whether a name can be a command. It becomes a file name in the bin
# directory, a line in the receipt and text on the terminal.
valid_command_name() {
	case "$1" in
		"" | [!A-Za-z0-9_]* | *[!A-Za-z0-9._+-]*) return 1 ;;
	esac
	return 0
}

# Creates the directory the asset unpacks into and sets single_name for an
# asset that is one command instead of an archive. The directory lies in
# $instl_home, where the swap is a rename; unpacked in $tmp_dir, the files
# would be copied across file systems wherever /tmp is one of its own.
prepare_stage() {
	single_name=""
	case "$asset_format" in
		gz | xz) single_name=$(command_name_of "${asset_name%.*}") ;;
		binary | appimage) single_name=$(command_name_of "$asset_name") ;;
	esac
	case "$asset_format" in
		gz | xz | binary | appimage)
			valid_command_name "$single_name" || die "Cannot name a command after $asset_name"
			;;
	esac
	staging_dir=$(staging_path)
	stage="$staging_dir/stage"
	rm -rf "$staging_dir"
	mkdir -p "$stage" || die "Could not write to $(tilde "$instl_home")"
}

# Unpacks the tar archive on stdin into $stage, then reads the input to its
# end: tar stops at the end of the archive, and a writer cut off there would
# leave the download short.
# tar -o: root gets files owned by root, not by the IDs in the archive.
untar() {
	untar_status=0
	case "$asset_format" in
		tar.gz) tar -xzof - -C "$stage" ;;
		tar.xz) xz -dc | tar -xof - -C "$stage" ;;
		tar.bz2) bzip2 -dc | tar -xof - -C "$stage" ;;
		tar.zst) zstd -dc | tar -xof - -C "$stage" ;;
		tar) tar -xof - -C "$stage" ;;
	esac || untar_status=1
	cat >/dev/null
	return "$untar_status"
}

# Downloads a tar archive and unpacks it from the stream, which saves the
# time tar would take after the download. Returns non-zero when any part
# failed; the caller then downloads to a file, which also tells a failed
# download from a broken archive.
stream_asset() {
	rm -f "$tmp_dir/download.failed"
	{ download "$asset_url" - 2>"$tmp_dir/stream.err" || : >"$tmp_dir/download.failed"; } |
		tee "$tmp_dir/asset" | untar 2>>"$tmp_dir/stream.err" || return 1
	[ ! -e "$tmp_dir/download.failed" ] && size_matches "$tmp_dir/asset"
}

# Downloads the asset to $tmp_dir/asset. Sets asset_unpacked=1 when the
# files are in $stage already.
download_asset() {
	archive="$tmp_dir/asset"
	asset_unpacked=0
	case "$asset_format" in
		tar | tar.*)
			# Only a known size proves that the stream arrived whole.
			case "$asset_size" in
				"" | *[!0-9]*) ;;
				*)
					if stream_asset; then
						asset_unpacked=1
						return
					fi
					ui_debug "unpacking from the stream failed, downloading to a file"
					rm -rf "$stage"
					mkdir "$stage"
					;;
			esac
			;;
	esac
	download "$asset_url" "$archive" || die "Could not download $asset_name" "$asset_url"
	size_matches "$archive" || die "The download of $asset_name is incomplete" \
		"received $actual_size of $asset_size bytes" "Run the command again."
}

# Unpacks the asset into $stage, unless the download did so, and sets
# payload_root to the directory that becomes the app directory.
unpack() {
	ui_debug "unpacking $asset_format into $stage"
	if [ "$asset_unpacked" = 0 ]; then
		case "$asset_format" in
			tar | tar.*) untar <"$archive" ;;
			zip) unzip_to "$archive" "$stage" ;;
			gz) gzip -dc "$archive" >"$stage/$single_name" ;;
			xz) xz -dc "$archive" >"$stage/$single_name" ;;
			binary | appimage) cp "$archive" "$stage/$single_name" ;;
			*) false ;;
		esac || die "Could not unpack $asset_name"
	fi

	# Root unpacks with the modes in the archive. Nobody else may write to the
	# files, and none of them runs with the rights of its owner.
	chmod -R go-w,a-s "$stage" 2>/dev/null || true
	# The folder macOS adds to zip files holds no part of the program.
	rm -rf "$stage/__MACOSX"

	# An archive that wraps everything in one folder gets that folder unwrapped.
	payload_root="$stage"
	entries=$(ls -A "$stage")
	case "$entries" in
		"" | *"
"*) ;;
		*) [ -d "$stage/$entries" ] && [ ! -L "$stage/$entries" ] && payload_root="$stage/$entries" ;;
	esac
	return 0
}

is_native_binary() {
	# Unquoted on purpose: the split drops the spacing, which differs per od.
	# shellcheck disable=SC2046
	set -- $(od -An -tx1 -N4 "$1" 2>/dev/null)
	case "${1:-}${2:-}${3:-}${4:-}" in
		7f454c46 | cffaedfe | cefaedfe | feedfacf | feedface | cafebabe) return 0 ;;
	esac
	return 1
}

# Tests whether an executable file starts with a shebang.
is_script() {
	[ "$(dd if="$1" bs=2 count=1 2>/dev/null)" = '#!' ]
}

# Finds the commands in the payload and writes "relative path<TAB>name" lines
# to $tmp_dir/commands.txt, shallowest first. Native binaries win; scripts
# only count when the payload has no binary at all. Reading a file's first
# bytes costs a process, so the files marked executable are read first, and
# the others only when no binary is among those: a zip packed on Windows
# marks nothing.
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
	: >"$tmp_dir/plain.txt"
	while IFS= read -r rel; do
		case "$rel" in
			*.so | *.so.* | *.dylib | *.a | *.o | *.class | *.jar | *.dll | *.node | *.wasm) continue ;;
		esac
		if [ ! -x "$payload_root/$rel" ]; then
			printf '%s\n' "$rel" >>"$tmp_dir/plain.txt"
		elif is_native_binary "$payload_root/$rel"; then
			printf '%s\n' "$rel" >>"$tmp_dir/binaries.txt"
		elif is_script "$payload_root/$rel"; then
			# Setup scripts go by their whole name, so "installer-tool" stays.
			case "${rel##*/}" in
				install | install.* | installer | installer.* | uninstall | uninstall.* | uninstaller | uninstaller.* | setup | setup.* | *.bash | *.zsh | *.fish) ;;
				*) printf '%s\n' "$rel" >>"$tmp_dir/scripts.txt" ;;
			esac
		fi
	done <"$tmp_dir/files.txt"
	if [ ! -s "$tmp_dir/binaries.txt" ]; then
		while IFS= read -r rel; do
			if is_native_binary "$payload_root/$rel"; then
				printf '%s\n' "$rel" >>"$tmp_dir/binaries.txt"
			fi
		done <"$tmp_dir/plain.txt"
	fi
	found_list="$tmp_dir/binaries.txt"
	[ -s "$found_list" ] || found_list="$tmp_dir/scripts.txt"
	# The second awk applies the rule of valid_command_name.
	LC_ALL=C awk -v mode=names -f "$tmp_dir/assets.awk" "$found_list" |
		LC_ALL=C awk -F '\t' 'NF == 2 && $2 ~ /^[A-Za-z0-9_][A-Za-z0-9._+-]*$/ && !seen[$2]++' >"$tmp_dir/commands.txt"
	[ -s "$tmp_dir/commands.txt" ] || die "$asset_name contains no executable" \
		"installer.dev links native binaries (or scripts with a shebang) from the release file."
	ui_debug "commands: $(cut -f 2 "$tmp_dir/commands.txt" | tr '\n' ' ')"
}

# Fails when the install directory holds something no install put there.
# INSTL_HOME may point at a directory with other content.
check_app_dir() {
	[ -e "$app_dir" ] || [ -L "$app_dir" ] || return 0
	[ ! -f "$receipt" ] || return 0
	if [ -d "$app_dir" ] && [ -z "$(ls -A "$app_dir" 2>/dev/null)" ]; then
		return 0
	fi
	if [ "${INSTL_FORCE:-0}" = 1 ]; then
		ui_warn "Replacing $(tilde "$app_dir"), which holds no install receipt"
	else
		die "$(tilde "$app_dir") already exists" \
			"Not replaced because it holds no install receipt, so installer.dev did not put it there." \
			"Move it away, or run again with INSTL_FORCE=1 to replace it."
	fi
}

# Fails when a command name is taken by something this install does not own.
check_conflicts() {
	while IFS='	' read -r rel name; do
		target="$bin_dir/$name"
		if [ -d "$target" ] && [ ! -L "$target" ]; then
			die "$(tilde "$target") is a directory" "The command $name cannot be linked there. Move the directory away."
		elif [ -L "$target" ]; then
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
		# -e follows the link, so the file it points at has to exist.
		[ -L "$bin_dir/$name" ] && [ -e "$bin_dir/$name" ] || return 1
		case "$(readlink "$bin_dir/$name")" in
			"$app_dir"/*) ;;
			*) return 1 ;;
		esac
	done <"$tmp_dir/receipt-commands.txt"
}

# Moves the payload into place and links the commands. The payload gets its
# receipt in the staging directory, on the file system of $instl_home, so the
# swap is two renames and the install directory always holds a whole install.
commit() {
	mkdir -p "$(dirname "$app_dir")" "$bin_dir" || die "Could not create $(tilde "$bin_dir")"
	# The previous receipt names the links that unlink_dropped checks.
	previous_bin=$(receipt_get "$receipt" bin_dir)
	[ -n "$previous_bin" ] || previous_bin=$bin_dir
	: >"$tmp_dir/previous-commands.txt"
	[ ! -f "$receipt" ] || sed -n 's/^command=//p' "$receipt" >"$tmp_dir/previous-commands.txt"
	mv "$payload_root" "$staging_dir/new" || die "Could not write to $(tilde "$instl_home")"
	while IFS='	' read -r rel name; do
		chmod 755 "$staging_dir/new/$rel" || die "Could not make $name executable"
	done <"$tmp_dir/commands.txt"
	{
		printf 'source=%s\n' "$INSTL_ORIGIN/$INSTL_OWNER/$INSTL_REPO"
		printf 'version=%s\n' "$release_tag"
		printf 'asset=%s\n' "$asset_name"
		printf 'installed=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
		printf 'bin_dir=%s\n' "$bin_dir"
		[ -n "$INSTL_VERSION" ] && [ "$INSTL_VERSION" != latest ] && printf 'pinned=true\n'
		[ -n "$INSTL_MATCH" ] && printf 'match=%s\n' "$INSTL_MATCH"
		cut -f 2 "$tmp_dir/commands.txt" | sed 's/^/command=/'
	} >"$staging_dir/new/.instl-receipt" || die "Could not write the install receipt"

	# A signal between the two renames would leave no install behind.
	trap '' HUP INT TERM
	if [ -e "$app_dir" ] || [ -L "$app_dir" ]; then
		mv "$app_dir" "$staging_dir/old" || die "Could not replace $(tilde "$app_dir")"
	fi
	if ! mv "$staging_dir/new" "$app_dir"; then
		if [ -e "$staging_dir/old" ] || [ -L "$staging_dir/old" ]; then
			if ! mv "$staging_dir/old" "$app_dir"; then
				# The marker keeps the cleanup away from the previous install.
				: >"$staging_dir/keep"
				instl_changed=1
				die "Could not move the new files into $(tilde "$app_dir")" \
					"The previous install is in $(tilde "$staging_dir/old")"
			fi
		fi
		die "Could not move the new files into $(tilde "$app_dir")"
	fi
	instl_changed=1
	set_traps
	rm -rf "$staging_dir" || true
	rmdir "${staging_dir%/*}" 2>/dev/null || true

	while IFS='	' read -r rel name; do
		rm -f "$bin_dir/$name" || die "Could not replace $(tilde "$bin_dir/$name")"
		ln -s "$app_dir/$rel" "$bin_dir/$name" || die "Could not link $(tilde "$bin_dir/$name")"
	done <"$tmp_dir/commands.txt"
	unlink_dropped
}

# Removes the links of commands the previous release had and this one lacks,
# so a renamed command leaves no dangling link behind. Such a link points into
# $app_dir and no longer resolves.
unlink_dropped() {
	: >"$tmp_dir/unlinked.txt"
	while IFS= read -r name; do
		target="$previous_bin/$name"
		[ -L "$target" ] && [ ! -e "$target" ] || continue
		case "$(readlink "$target")" in
			"$app_dir"/*)
				rm -f "$target" || die "Could not remove $(tilde "$target")"
				printf '%s\n' "$target" >>"$tmp_dir/unlinked.txt"
				;;
		esac
	done <"$tmp_dir/previous-commands.txt"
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
	# A date without %N leaves the N in, or prints the ten digits of the
	# seconds alone.
	now=$(date +%s%3N 2>/dev/null || true)
	case "$now" in
		'' | *[!0-9]*) ;;
		?????????????*) printf '%s\n' "$now" && return ;;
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
	[ "$ms" -ge 0 ] || return 0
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
		ui_end "$done_text Open a new terminal, then run $(cmd "$first_command")"
	elif path_has "$bin_dir"; then
		ui_end "$done_text Run $(cmd "$first_command") to get started"
	else
		ui_end "$done_text Run $(cmd "$(tilde "$bin_dir")/$first_command") or add the directory to PATH"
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
		[ "$(receipt_get "$receipt" asset)" = "$asset_name" ] &&
		[ "$(receipt_get "$receipt" match)" = "$INSTL_MATCH" ] && links_intact; then
		sed -n 's/^command=//p' "$receipt" | sed 's/^/x	/' >"$tmp_dir/commands.txt"
		install_result=current
		return
	fi

	check_app_dir
	prepare_stage
	prepare_verify
	ui_wait "Downloading $asset_name"
	download_asset
	start_hash
	size_text=$(human_size "$asset_size")
	ui_step "Downloaded" "$asset_name${size_text:+ $(dim "$g_dot $size_text")}"
	unpack
	verify_asset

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
