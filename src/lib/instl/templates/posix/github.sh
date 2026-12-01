# GitHub access: the release lookup runs on this machine, against the public
# API. GITHUB_TOKEN or GH_TOKEN raises the rate limit from 60 to 5000 requests
# per hour; it is only ever sent to api.github.com.

# wget for the API: api_wget <output file> [wget arguments]
api_wget() {
	api_out=$1
	shift
	wget --quiet --server-response -T 20 --output-document="$api_out" --user-agent="installer.dev" \
		--header="Accept: application/vnd.github+json" --header="X-GitHub-Api-Version: 2022-11-28" \
		"$@" "$api_url" 2>"$tmp_dir/wget.err" || true
}

# Fetches an API path into a file and sets api_status to the HTTP status
# (000 when the request failed before an answer arrived).
api_get() {
	api_url="https://api.github.com$1"
	api_token="${GITHUB_TOKEN:-${GH_TOKEN:-}}"
	# The token goes into a header and a config file. A quote or a line break
	# in it would add lines of its own to either.
	case "$api_token" in
		*[!A-Za-z0-9_.=+/~-]*)
			die "GITHUB_TOKEN or GH_TOKEN holds characters that no GitHub token has" \
				"Check it for quotes, spaces and line breaks, or unset it."
			;;
	esac
	ui_debug "GET $api_url$([ -n "$api_token" ] && printf ' (with token)')"
	if [ "$http_tool" = curl ]; then
		# The token goes through a config file on stdin so it never shows up in
		# the process list.
		api_status=$(
			{
				printf 'header = "Accept: application/vnd.github+json"\n'
				printf 'header = "X-GitHub-Api-Version: 2022-11-28"\n'
				[ -n "$api_token" ] && printf 'header = "Authorization: Bearer %s"\n' "$api_token"
				true
			} | curl --config - --proto '=https' --tlsv1.2 --silent --show-error --location \
				--retry 3 --retry-delay 1 --connect-timeout 20 --speed-limit 1 --speed-time 30 \
				--user-agent "installer.dev" --output "$2" --write-out '%{http_code}' "$api_url" 2>"$tmp_dir/curl.err"
		) || api_status=000
	else
		if [ -z "$api_token" ]; then
			api_wget "$2"
		elif wget --version 2>/dev/null | grep -q "GNU Wget"; then
			# GNU wget takes the token from a startup file, which keeps it out of
			# the process list. The file starts with the user's own settings,
			# because --config replaces theirs.
			{
				cat "${WGETRC:-$HOME/.wgetrc}" 2>/dev/null || true
				printf '\nheader = Authorization: Bearer %s\n' "$api_token"
			} >"$tmp_dir/wgetrc"
			api_wget "$2" --config="$tmp_dir/wgetrc"
		else
			# busybox wget reads no such file, so the token is an argument.
			api_wget "$2" --header="Authorization: Bearer $api_token"
		fi
		api_status=$(sed -n 's/.*HTTP\/[0-9.]* \([0-9][0-9][0-9]\).*/\1/p' "$tmp_dir/wget.err" | tail -n 1)
		[ -n "$api_status" ] || api_status=000
		if [ -z "${wget_warned:-}" ] && grep -q "certificate validation not implemented" "$tmp_dir/wget.err"; then
			wget_warned=1
			ui_warn "This wget cannot verify TLS certificates. Install curl for a verified connection."
		fi
	fi
	ui_debug "HTTP $api_status"
}

# Downloads a public URL to a file. Returns non-zero on failure.
download() {
	ui_debug "GET $1"
	if [ "$http_tool" = curl ]; then
		curl --proto '=https' --tlsv1.2 --fail --silent --show-error --location \
			--retry 3 --retry-delay 1 --connect-timeout 20 --speed-limit 1 --speed-time 30 \
			--user-agent "installer.dev" --output "$2" "$1"
	else
		wget --quiet -T 20 --user-agent="installer.dev" --output-document="$2" "$1"
	fi
}

# Looks up the release (pinned or latest) and leaves the parsed listing in
# $tmp_dir/release.txt and the tag in release_tag.
fetch_release() {
	if [ -n "$INSTL_VERSION" ] && [ "$INSTL_VERSION" != latest ]; then
		case "$INSTL_VERSION" in
			*[!A-Za-z0-9._+/-]* | *..*) die "INSTL_VERSION is not a valid release tag: $INSTL_VERSION" ;;
		esac
		release_path="/repos/$INSTL_OWNER/$INSTL_REPO/releases/tags/$INSTL_VERSION"
	else
		release_path="/repos/$INSTL_OWNER/$INSTL_REPO/releases/latest"
	fi

	ui_wait "Looking up the release"
	api_get "$release_path" "$tmp_dir/release.json"
	LC_ALL=C awk -f "$tmp_dir/release.awk" "$tmp_dir/release.json" >"$tmp_dir/release.txt" 2>/dev/null || true
	api_message=$(sed -n 's/^message	//p' "$tmp_dir/release.txt")

	case "$api_status" in
		200) ;;
		404)
			api_get "/repos/$INSTL_OWNER/$INSTL_REPO" "$tmp_dir/repo.json"
			if [ "$api_status" = 404 ]; then
				die "Repository $INSTL_OWNER/$INSTL_REPO not found" \
					"It may be private, renamed or deleted. Check $(em "https://github.com/$INSTL_OWNER/$INSTL_REPO")"
			elif [ -n "$INSTL_VERSION" ] && [ "$INSTL_VERSION" != latest ]; then
				die "Release $INSTL_VERSION not found in $INSTL_OWNER/$INSTL_REPO" \
					"See the published releases at $(em "https://github.com/$INSTL_OWNER/$INSTL_REPO/releases")"
			else
				die "$INSTL_OWNER/$INSTL_REPO has no published release" \
					"Drafts and pre-releases are not installed. Releases: $(em "https://github.com/$INSTL_OWNER/$INSTL_REPO/releases")"
			fi
			;;
		401)
			die "GitHub rejected the token in GITHUB_TOKEN or GH_TOKEN" "Unset it or replace it with a valid token."
			;;
		403 | 429)
			case "$api_message" in
				*"rate limit"*)
					die "GitHub API rate limit reached" \
						"Anonymous requests are limited to 60 per hour per IP address." \
						"Wait a while, or set GITHUB_TOKEN to a GitHub token and run the command again."
					;;
			esac
			die "GitHub refused the request (HTTP $api_status)" "${api_message:-No details were returned.}"
			;;
		000)
			die "Could not reach api.github.com" \
				"Check your network connection and proxy settings." \
				"$(cat "$tmp_dir/curl.err" "$tmp_dir/wget.err" 2>/dev/null | head -n 1)"
			;;
		*)
			die "GitHub returned HTTP $api_status" "${api_message:-No details were returned.}"
			;;
	esac

	release_tag=$(sed -n 's/^tag	//p' "$tmp_dir/release.txt")
	[ -n "$release_tag" ] || die "GitHub returned a release without a tag"
}

# Picks the asset for this host. Sets asset_name, asset_url, asset_digest,
# asset_size, asset_format, asset_note, and sums_name/sums_url when the
# release publishes a checksum file.
choose_asset() {
	LC_ALL=C awk -v mode=select -v os="$host_os" -v arch="$host_arch" -v libc="$host_libc" \
		-v avx2="$host_avx2" -v repo="$(printf '%s' "$INSTL_REPO" | tr '[:upper:]' '[:lower:]')" \
		-v have_unzip="$have_unzip" -v have_xz="$have_xz" -v have_bzip2="$have_bzip2" -v have_zstd="$have_zstd" \
		-f "$tmp_dir/assets.awk" "$tmp_dir/release.txt" >"$tmp_dir/choice.txt"

	if [ "$INSTL_VERBOSE" = 1 ]; then
		sort -t '	' -k2,2nr "$tmp_dir/choice.txt" | sed -n 's/^cand	\([^	]*\)	\(.*\)$/\1 \2/p' | while IFS= read -r line; do
			ui_debug "candidate: $line"
		done
	fi

	best=$(sed -n 's/^best	//p' "$tmp_dir/choice.txt")
	if [ -z "$best" ]; then
		asset_count=$(grep -c '^asset	' "$tmp_dir/release.txt" || true)
		if [ "$asset_count" = 0 ]; then
			die "Release $release_tag of $INSTL_OWNER/$INSTL_REPO has no files attached" \
				"installer.dev installs prebuilt binaries from release assets."
		fi
		die "No file in release $release_tag fits $host_os/$host_arch" \
			"Published files: $(sed -n 's/^asset	\([^	]*\).*/\1/p' "$tmp_dir/release.txt" | head -n 12 | tr '\n' ' ')" \
			"How installer.dev picks files: $(em "$INSTL_ORIGIN/docs/maintainers")"
	fi

	asset_name=$(printf '%s' "$best" | cut -f 1)
	asset_url=$(printf '%s' "$best" | cut -f 2)
	asset_digest=$(printf '%s' "$best" | cut -f 3)
	asset_size=$(printf '%s' "$best" | cut -f 4)
	asset_format=$(printf '%s' "$best" | cut -f 5)
	asset_note=$(printf '%s' "$best" | cut -f 6)
	sums_name=$(sed -n 's/^sums	\([^	]*\)	.*/\1/p' "$tmp_dir/choice.txt")
	sums_url=$(sed -n 's/^sums	[^	]*	\(.*\)/\1/p' "$tmp_dir/choice.txt")

	case "$asset_name" in
		"" | . | .. | */*) die "Unexpected file name in release $release_tag: $asset_name" ;;
	esac
	github_url "$asset_url" || die "Unexpected download URL for $asset_name: $asset_url"
	[ -z "$sums_url" ] || github_url "$sums_url" || die "Unexpected download URL for $sums_name: $sums_url"
}

# Tests whether a download URL points at GitHub.
github_url() {
	case "$1" in
		https://github.com/* | https://objects.githubusercontent.com/*) return 0 ;;
	esac
	return 1
}

# Stops when the download is not as long as the release says, which means
# the transfer was cut short.
check_size() {
	case "$asset_size" in
		"" | *[!0-9]*) return 0 ;;
	esac
	actual_size=$(wc -c <"$1" | tr -d ' ')
	[ "$actual_size" = "$asset_size" ] || die "The download of $asset_name is incomplete" \
		"received $actual_size of $asset_size bytes" "Run the command again."
}

sha256_of() {
	case "$sha256_tool" in
		sha256sum) sha256sum "$1" | cut -d ' ' -f 1 ;;
		shasum) shasum -a 256 "$1" | cut -d ' ' -f 1 ;;
		openssl) openssl dgst -sha256 -r "$1" | cut -d ' ' -f 1 ;;
	esac
}

# Verifies the download against GitHub's digest or the release's checksum
# file. Sets verified_by, or leaves it empty when nothing could be checked.
verify_asset() {
	verified_by=""
	expected=""
	source=""
	case "$asset_digest" in
		sha256:*)
			expected=${asset_digest#sha256:}
			source="GitHub digest"
			;;
	esac

	if [ -z "$sha256_tool" ]; then
		unverified_reason="no SHA-256 tool (sha256sum, shasum or openssl) is installed"
	elif [ -n "$expected" ]; then
		actual=$(sha256_of "$1")
		ui_debug "sha256 expected=$expected actual=$actual ($source)"
		[ "$actual" = "$expected" ] || die "Checksum mismatch for $asset_name" \
			"expected $expected" "received $actual" "The download was discarded."
		verified_by=$source
	elif [ -n "$sums_url" ]; then
		download "$sums_url" "$tmp_dir/sums" || die "Could not download $sums_name"
		actual=$(sha256_of "$1")
		# A line names the file ("<hash>  name", "<hash> *name", "<hash>  dist/name"
		# or BSD style "SHA256 (name) = <hash>") and carries one or more hex hashes.
		match=$(awk -v name="$asset_name" -v want="$actual" '
			NF == 0 { next }
			{
				lines++
				named = 0
				for (i = 1; i <= NF; i++) {
					f = $i
					sub(/^\*/, "", f); sub(/^\(/, "", f); sub(/\)$/, "", f); sub(/^.*\//, "", f)
					if (f == name) named = 1
				}
				for (i = 1; i <= NF; i++) {
					h = tolower($i)
					if (length(h) != 64 || h !~ /^[0-9a-f]+$/) continue
					if (named) { listed_named = 1; if (h == want) ok_named = 1 }
					listed_any = 1
					if (h == want) ok_any = 1
				}
			}
			END {
				if (listed_named) print ok_named ? "ok" : "mismatch"
				else if (lines == 1 && listed_any) print ok_any ? "ok" : "mismatch"
				else print "missing"
			}' "$tmp_dir/sums")
		ui_debug "sha256 actual=$actual checksum file=$sums_name result=$match"
		case "$match" in
			ok) verified_by=$sums_name ;;
			mismatch) die "Checksum mismatch for $asset_name" "$sums_name lists a different SHA-256." "The download was discarded." ;;
			*) unverified_reason="$sums_name does not list $asset_name" ;;
		esac
	else
		unverified_reason="the release publishes no checksum"
	fi

	if [ -z "$verified_by" ]; then
		if [ "${INSTL_REQUIRE_CHECKSUM:-0}" = 1 ]; then
			die "Could not verify $asset_name" "Reason: $unverified_reason." "INSTL_REQUIRE_CHECKSUM=1 requires a verified download."
		fi
		ui_warn "Not verified: $unverified_reason"
	else
		ui_step "Verified" "sha256 $(dim "$g_dot $verified_by")"
	fi
}
