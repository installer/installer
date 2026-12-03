# Release asset rules shared by the installer: picks the asset that fits the
# host and derives command names from file names.
#
# mode=select reads "asset<TAB>name<TAB>url<TAB>digest<TAB>size" lines (the
# output of release.awk) and prints:
#   cand<TAB>score<TAB>name           every asset that fits the host
#   skip<TAB>score<TAB>name           an asset that fits but misses a want term
#   best<TAB>name<TAB>url<TAB>digest<TAB>size<TAB>format<TAB>note
#   sums<TAB>name<TAB>url             checksum file covering the best asset
# Variables: os, arch, libc, avx2, repo, have_unzip, have_xz, have_bzip2,
# have_zstd, and want: comma-separated terms that the asset name must all
# contain, ignoring case (INSTL_MATCH). An empty want matches every asset.
#
# mode=names reads one file path per line and prints "path<TAB>command".
# Variables: repo.
#
# The PowerShell installer ports these rules; keep both in sync.

BEGIN {
	FS = "\t"
	split("linux darwin macos macosx osx mac windows win freebsd netbsd openbsd dragonfly illumos solaris", os_words, " ")
	for (i in os_words) os_word[os_words[i]] = 1

	arch_of["amd64"] = "x86_64"; arch_of["x64"] = "x86_64"; arch_of["64bit"] = "x86_64"
	arch_of["i386"] = "i386"; arch_of["i486"] = "i386"; arch_of["i586"] = "i386"; arch_of["i686"] = "i386"
	arch_of["386"] = "i386"; arch_of["x86"] = "i386"; arch_of["32bit"] = "i386"; arch_of["ia32"] = "i386"
	arch_of["arm64"] = "arm64"
	arch_of["armv7"] = "armv7"; arch_of["armv7l"] = "armv7"; arch_of["armv7hl"] = "armv7"; arch_of["armv7a"] = "armv7"; arch_of["armhf"] = "armv7"
	arch_of["arm"] = "armv6"; arch_of["armv6"] = "armv6"; arch_of["armv6l"] = "armv6"; arch_of["armv6hl"] = "armv6"
	arch_of["armv5"] = "armv5"; arch_of["armv5te"] = "armv5"; arch_of["armel"] = "armv5"
	arch_of["riscv64"] = "riscv64"; arch_of["riscv64gc"] = "riscv64"
	arch_of["ppc64le"] = "ppc64le"; arch_of["ppc64el"] = "ppc64le"; arch_of["powerpc64le"] = "ppc64le"
	arch_of["ppc64"] = "ppc64"; arch_of["s390x"] = "s390x"
	arch_of["loong64"] = "loong64"; arch_of["loongarch64"] = "loong64"
	arch_of["mips"] = "mips"; arch_of["mipsle"] = "mipsle"; arch_of["mipsel"] = "mipsle"
	arch_of["mips64"] = "mips64"; arch_of["mips64le"] = "mips64le"; arch_of["mips64el"] = "mips64le"
	arch_of["universal"] = "universal"; arch_of["all"] = "universal"; arch_of["fat"] = "universal"

	split("debug dbg symbols pdb dsym source sources src", skip_words, " ")
	for (i in skip_words) skip_word[skip_words[i]] = 1

	want_count = split(tolower(want), want_term, ",")

	best_score = -1
	sums_rank = 0
}

# Tests whether a name contains every want term.
function wanted(name,    lc, i) {
	lc = tolower(name)
	for (i = 1; i <= want_count; i++) {
		if (want_term[i] != "" && index(lc, want_term[i]) == 0) return 0
	}
	return 1
}

# Lowercases a name and splits it into tokens on anything that is not a letter
# or digit. Multi-part aliases are rewritten first so "x86_64" does not leave
# a stray "x86" token behind.
function tokenize(name,    s) {
	s = tolower(name)
	gsub(/x86[-_]64/, "amd64", s)
	gsub(/aarch64/, "arm64", s)
	gsub(/64-bit/, "64bit", s)
	gsub(/32-bit/, "32bit", s)
	gsub(/[^a-z0-9]+/, " ", s)
	return split(s, tok, " ")
}

# Maps one token to a canonical OS, or "" when the token names none. Accepts a
# numeric suffix ("linux64", "win32", "macos12"), which may also imply an arch
# through tok_arch.
function token_os(t,    base, suffix) {
	tok_arch = ""
	base = t
	suffix = ""
	if (match(t, /[0-9]+$/)) {
		base = substr(t, 1, RSTART - 1)
		suffix = substr(t, RSTART)
	}
	if (!(base in os_word)) return ""
	if (suffix == "64") tok_arch = "x86_64"
	else if (suffix == "32") tok_arch = "i386"
	else if (suffix != "" && base != "macos" && base != "macosx") return ""
	if (base == "macos" || base == "macosx" || base == "osx" || base == "mac") return "darwin"
	if (base == "win") return "windows"
	return base
}

function is_version(t) {
	return t ~ /^v?[0-9]/
}

function format_of(lc) {
	if (lc ~ /\.(tar\.gz|tgz)$/) return "tar.gz"
	if (lc ~ /\.(tar\.xz|txz)$/) return "tar.xz"
	if (lc ~ /\.(tar\.bz2|tbz2|tbz)$/) return "tar.bz2"
	if (lc ~ /\.(tar\.zst|tzst)$/) return "tar.zst"
	if (lc ~ /\.tar$/) return "tar"
	if (lc ~ /\.zip$/) return "zip"
	if (lc ~ /\.gz$/) return "gz"
	if (lc ~ /\.xz$/) return "xz"
	if (lc ~ /\.exe$/) return "exe"
	if (lc ~ /\.appimage$/) return "appimage"
	if (lc ~ /\.(sha256|sha256sum|sha512|sha512sum|sha1|md5|sig|asc|pem|crt|cert|sbom|spdx|json|jsonl|bundle|txt|md|deb|rpm|apk|msi|msix|pkg|dmg|snap|flatpak|zsync|bsdiff|sh|ps1|bat|cmd|yml|yaml|html|pdf|7z|rar|whl|jar|vsix|patch|diff|so|dylib|dll|sum|sums)$/) return ""
	return "binary"
}

# Score for an archive or binary format on this host, or -1 when the host
# cannot unpack or run it.
function format_score(f) {
	if (os == "windows") {
		if (f == "zip") return 10
		if (f == "exe") return 6
		if (f == "tar.gz") return 8
		return -1
	}
	if (f == "tar.gz" || f == "tar") return 10
	if (f == "tar.xz") return have_xz ? 10 : -1
	if (f == "tar.bz2") return have_bzip2 ? 9 : -1
	if (f == "tar.zst") return have_zstd ? 9 : -1
	if (f == "zip") return have_unzip ? 8 : -1
	if (f == "binary") return 6
	if (f == "gz") return 5
	if (f == "xz") return have_xz ? 5 : -1
	if (f == "appimage") return os == "linux" ? 3 : -1
	return -1
}

# Score for an asset built for asset_arch on this host, or -1 when it cannot
# run here. Sets arch_note when the match relies on emulation or an older
# instruction set.
function arch_score(asset_arch) {
	arch_note = ""
	if (asset_arch == "") return arch == "x86_64" ? 20 : 10
	if (asset_arch == arch) return 100
	if (asset_arch == "universal") return os == "darwin" ? 95 : -1
	if (arch == "arm64" && asset_arch == "x86_64") {
		if (os == "darwin") { arch_note = "rosetta"; return 40 }
		if (os == "windows") { arch_note = "emulation"; return 40 }
	}
	if (arch == "armv7" && asset_arch == "armv6") return 80
	if (arch == "armv7" && asset_arch == "armv5") return 60
	if (arch == "armv6" && asset_arch == "armv5") return 80
	return -1
}

function libc_score(asset_libc) {
	libc_note = ""
	if (os == "windows") return asset_libc == "msvc" ? 5 : 0
	if (os != "linux") return 0
	if (libc == "musl") {
		if (asset_libc == "musl") return 30
		if (asset_libc == "gnu") { libc_note = "glibc build on a musl system"; return 0 }
		return 25
	}
	if (asset_libc == "musl") return 20
	return 30
}

# Rates one asset; returns -1 when it does not fit the host.
function rate(name,    lc, body, n, i, t, asset_os, asset_arch, implied, asset_libc, f, fs, as, score, rest, o) {
	lc = tolower(name)
	f = format_of(lc)
	if (f == "") return -1
	fs = format_score(f)
	if (fs < 0) return -1
	if (f == "exe" && os != "windows") return -1

	# Tokens inside the repo name never describe the platform ("mac-tool").
	body = lc
	if (index(lc, repo) == 1) body = substr(lc, length(repo) + 1)
	n = tokenize(body)
	asset_os = ""
	asset_arch = ""
	implied = 0
	asset_libc = ""
	score = 0
	for (i = 1; i <= n; i++) {
		t = tok[i]
		if (t in skip_word) return -1
		o = token_os(t)
		if (o != "") {
			if (asset_os == "") asset_os = o
			if (tok_arch != "" && asset_arch == "") {
				asset_arch = tok_arch
				implied = 1
			}
			continue
		}
		if (t in arch_of) {
			if (asset_arch == "" || implied) {
				asset_arch = arch_of[t]
				implied = 0
			}
			continue
		}
		if (t ~ /^musl/) asset_libc = "musl"
		else if (t ~ /^gnu/) {
			if (asset_libc == "") asset_libc = "gnu"
		} else if (t == "msvc") asset_libc = "msvc"
		else if (t == "android") return -1
		else if (t == "profile") score -= 50
		else if (t == "baseline") score += avx2 ? -5 : 5
	}
	if (asset_os != os) return -1

	as = arch_score(asset_arch)
	if (as < 0) return -1
	score += as + libc_score(asset_libc) + fs

	# Prefer the plain build: "<repo>-<version|os|arch>..." over variants such
	# as "<repo>-extended-..." or "<repo>-no-web-...".
	if (index(lc, repo) == 1) {
		rest = substr(lc, length(repo) + 1)
		if (rest ~ /^[^a-z0-9]/) {
			gsub(/x86[-_]64/, "amd64", rest)
			gsub(/aarch64/, "arm64", rest)
			sub(/^[^a-z0-9]+/, "", rest)
			sub(/[^a-z0-9].*$/, "", rest)
			if (is_version(rest) || token_os(rest) != "" || (rest in arch_of)) score += 15
		}
	}

	rated_format = f
	rated_note = arch_note != "" ? arch_note : libc_note
	return score
}

# Ranks checksum files: 4 for "<asset>.sha256", 3 for the same without the
# archive extension, 2 for SHA-256 sum lists, 1 for generic checksum lists,
# 0 for anything else. A sum file that names an OS belongs to another asset
# and only counts through ranks 3 and 4.
function sums_rank_of(lc, best_lc,    stem, n, i, t, rank) {
	stem = best_lc
	sub(/\.(tar\.gz|tgz|tar\.xz|txz|tar\.bz2|tbz2|tbz|tar\.zst|tzst|tar|zip|gz|xz|exe)$/, "", stem)
	if (lc == best_lc ".sha256" || lc == best_lc ".sha256sum") return 4
	if (lc == stem ".sha256" || lc == stem ".sha256sum") return 3
	if (lc ~ /\.(sig|asc|pem|bundle|json|sbom|minisig)$/) return 0
	n = tokenize(lc)
	rank = 0
	for (i = 1; i <= n; i++) {
		t = tok[i]
		if (token_os(t) != "") return 0
		if (t == "sha256sums" || t == "sha256sum" || t == "shasums256" || t == "sha256") rank = 2
		else if ((t == "checksums" || t == "checksum" || t == "sums") && rank < 1) rank = 1
	}
	return rank
}

# Command name for a file name. Names that carry a platform get cut before
# their first OS, arch or version token ("yq_linux_amd64" -> "yq",
# "tool_v1.2.0_linux_amd64" -> "tool"); other names stay as they are, so
# "foo-v2" keeps its version.
function command_name(base,    s, lc, out, seg, sep, next_sep, rest, n, i, platform) {
	s = base
	sub(/\.(exe|appimage|AppImage)$/, "", s)
	n = tokenize(s)
	platform = 0
	for (i = 2; i <= n; i++) {
		if (token_os(tok[i]) != "" || (tok[i] in arch_of)) platform = 1
	}
	if (!platform) return s
	out = ""
	sep = ""
	rest = s
	while (rest != "") {
		if (match(rest, /[-_.]/)) {
			seg = substr(rest, 1, RSTART - 1)
			next_sep = substr(rest, RSTART, 1)
			rest = substr(rest, RSTART + 1)
		} else {
			seg = rest
			next_sep = ""
			rest = ""
		}
		lc = tolower(seg)
		if (out != "" && (is_version(lc) || token_os(lc) != "" || (lc in arch_of) || lc == "x86" || lc == "aarch64")) return out
		out = out sep seg
		sep = next_sep
	}
	return out
}

mode == "select" && $1 == "asset" {
	assets++
	a_name[assets] = $2
	a_line[assets] = $2 "\t" $3 "\t" $4 "\t" $5
	a_url[assets] = $3
	s = rate($2)
	if (s < 0) next
	if (!wanted($2)) {
		print "skip\t" s "\t" $2
		next
	}
	print "cand\t" s "\t" $2
	if (s > best_score || s == best_score && (length($2) < length(best_name) || length($2) == length(best_name) && $2 < best_name)) {
		best_score = s
		best_name = $2
		best = a_line[assets] "\t" rated_format "\t" rated_note
	}
}

mode == "names" {
	n = split($0, parts, "/")
	print $0 "\t" command_name(parts[n])
}

END {
	if (mode != "select" || best_score < 0) exit
	print "best\t" best
	best_lc = tolower(best_name)
	for (i = 1; i <= assets; i++) {
		r = sums_rank_of(tolower(a_name[i]), best_lc)
		if (r > sums_rank || r == sums_rank && r > 0 && length(a_name[i]) < length(sums_name)) {
			sums_rank = r
			sums_name = a_name[i]
			sums_url = a_url[i]
		}
	}
	if (sums_rank > 0) print "sums\t" sums_name "\t" sums_url
}
