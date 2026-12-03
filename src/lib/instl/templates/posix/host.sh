# Host detection: OS, CPU, C library, available tools and install locations.

# shellcheck disable=SC2034 # Not every script splits fields.
tab='	'

have() {
	command -v "$1" >/dev/null 2>&1
}

detect_host() {
	host_os_name=$(uname -s)
	case "$host_os_name" in
		Linux) host_os=linux ;;
		Darwin) host_os=darwin ;;
		FreeBSD) host_os=freebsd ;;
		NetBSD) host_os=netbsd ;;
		OpenBSD) host_os=openbsd ;;
		MINGW* | MSYS* | CYGWIN*)
			die "This shell runs on Windows" \
				"Run this in PowerShell instead:" \
				"$(code "$instl_windows_command")"
			;;
		*) die "Unsupported operating system: $host_os_name" ;;
	esac

	host_arch_name=$(uname -m)
	case "$host_arch_name" in
		x86_64 | amd64) host_arch=x86_64 ;;
		aarch64 | arm64) host_arch=arm64 ;;
		armv7* | armv8l) host_arch=armv7 ;;
		armv6*) host_arch=armv6 ;;
		armv5*) host_arch=armv5 ;;
		i386 | i486 | i586 | i686 | x86) host_arch=i386 ;;
		riscv64) host_arch=riscv64 ;;
		ppc64le) host_arch=ppc64le ;;
		ppc64) host_arch=ppc64 ;;
		s390x) host_arch=s390x ;;
		loongarch64) host_arch=loong64 ;;
		*) host_arch=$host_arch_name ;;
	esac

	# An x86_64 shell under Rosetta still runs on Apple silicon.
	if [ "$host_os" = darwin ] && [ "$host_arch" = x86_64 ] &&
		[ "$(sysctl -n sysctl.proc_translated 2>/dev/null || true)" = 1 ]; then
		host_arch=arm64
	fi

	# A 32-bit userland on a 64-bit kernel needs 32-bit binaries.
	if [ "$host_os" = linux ] && [ "$(getconf LONG_BIT 2>/dev/null || true)" = 32 ]; then
		case "$host_arch" in
			x86_64) host_arch=i386 ;;
			arm64) host_arch=armv7 ;;
		esac
	fi

	host_libc=""
	if [ "$host_os" = linux ]; then
		host_libc=gnu
		if ls /lib/ld-musl-* >/dev/null 2>&1 || { ldd --version 2>&1 || true; } | grep -qi musl; then
			host_libc=musl
		fi
	fi

	# Some projects ship separate builds for x86_64 CPUs without AVX2.
	host_avx2=1
	if [ "$host_arch" = x86_64 ]; then
		case "$host_os" in
			linux) grep -q avx2 /proc/cpuinfo 2>/dev/null || host_avx2=0 ;;
			darwin) sysctl -n machdep.cpu.leaf7_features 2>/dev/null | grep -qi avx2 || host_avx2=0 ;;
		esac
	fi

	ui_debug "uname: $host_os_name $host_arch_name -> os=$host_os arch=$host_arch libc=${host_libc:-none} avx2=$host_avx2"
}

detect_tools() {
	if have curl; then
		http_tool=curl
	elif have wget; then
		http_tool=wget
	else
		die "Neither curl nor wget is installed" "Install one of them and run the command again."
	fi
	have tar || die "tar is not installed" "Install tar and run the command again."
	have mktemp || die "mktemp is not installed"

	have_unzip=0
	if have unzip || have bsdtar || have python3; then
		have_unzip=1
	elif have busybox && busybox unzip >/dev/null 2>&1; then
		have_unzip=1
	fi
	have_xz=0
	have xz && have_xz=1
	have_bzip2=0
	have bzip2 && have_bzip2=1
	have_zstd=0
	have zstd && have_zstd=1
	have_gzip=0
	have gzip && have_gzip=1

	sha256_tool=""
	if have sha256sum; then
		sha256_tool=sha256sum
	elif have shasum; then
		sha256_tool=shasum
	elif have openssl; then
		sha256_tool=openssl
	fi

	ui_debug "tools: http=$http_tool gzip=$have_gzip unzip=$have_unzip xz=$have_xz bzip2=$have_bzip2 zstd=$have_zstd sha256=${sha256_tool:-none}"
}

# Prints a path without trailing slashes. Links are compared with the paths
# as text, so "/opt/bin/" and "/opt/bin" have to come out the same.
trim_slashes() {
	trimmed=$1
	while :; do
		case "$trimmed" in
			?*/) trimmed=${trimmed%/} ;;
			*) break ;;
		esac
	done
	printf '%s' "$trimmed"
}

# Install locations. INSTL_HOME holds one directory per installed repo,
# INSTL_BIN_DIR the command links. Root installs go system-wide.
resolve_paths() {
	if [ "$(id -u)" = 0 ]; then
		# cloud-init and system services start root scripts without HOME.
		[ -n "${HOME:-}" ] || HOME=~root
		default_home=/usr/local/lib/instl
		default_bin=/usr/local/bin
	else
		[ -n "${HOME:-}" ] || die "HOME is not set"
		default_home="${XDG_DATA_HOME:-$HOME/.local/share}/instl"
		default_bin="$HOME/.local/bin"
	fi
	instl_home="${INSTL_HOME:-$default_home}"
	bin_dir="${INSTL_BIN_DIR:-$default_bin}"
	# A quoted or YAML value reaches the script with its tilde unexpanded.
	case "$instl_home" in \~ | \~/*) instl_home="$HOME${instl_home#"~"}" ;; esac
	case "$bin_dir" in \~ | \~/*) bin_dir="$HOME${bin_dir#"~"}" ;; esac
	# Receipts and the lists the scripts work through hold one path per line.
	case "$instl_home$bin_dir" in
		*"
"*) die "INSTL_HOME and INSTL_BIN_DIR must not contain a line break" ;;
	esac
	case "$instl_home" in /*) ;; *) die "INSTL_HOME must be an absolute path: $instl_home" ;; esac
	case "$bin_dir" in /*) ;; *) die "INSTL_BIN_DIR must be an absolute path: $bin_dir" ;; esac
	instl_home=$(trim_slashes "$instl_home")
	bin_dir=$(trim_slashes "$bin_dir")

	app_dir="$instl_home/$INSTL_SLUG"
	# shellcheck disable=SC2034 # The scripts for all installs read other receipts.
	receipt="$app_dir/.instl-receipt"

	ui_debug "paths: home=$instl_home bin=$bin_dir app=$app_dir"
}

# A failed redirection on a builtin ends a non-interactive shell, so the tty
# probe runs in a subshell.
can_prompt() {
	[ -z "${CI:-}" ] && (: </dev/tty) 2>/dev/null
}

make_temp_dir() {
	tmp_dir=$(mktemp -d 2>/dev/null || mktemp -d -t instl) || die "Could not create a temporary directory"
	set_traps
	ui_debug "temp: $tmp_dir"
}

# The directory an install is unpacked and put together in before it is
# swapped in. It lies in $instl_home, so the swap never crosses a file system. $$ is the
# same in the subshells of the update, so the main shell cleans up after them.
staging_path() {
	printf '%s' "$instl_home/.staging/$$"
}

# Removes the temporary files, and the staging directory of an install that
# did not get to its swap.
cleanup() {
	ui_settle
	# Background downloads and checksums of an install that stopped early.
	# shellcheck disable=SC2086 # Each variable holds one process ID or nothing.
	kill ${sums_pid:-} ${hash_pid:-} 2>/dev/null || true
	rm -rf "${tmp_dir:?}"
	cleanup_staging=$(staging_path)
	if [ -d "$cleanup_staging" ] && [ ! -e "$cleanup_staging/keep" ]; then
		rm -rf "$cleanup_staging"
		# Both go only when empty: the staging parent, and an install home
		# that the failed first install created.
		rmdir "${cleanup_staging%/*}" 2>/dev/null || true
		rmdir "$instl_home" 2>/dev/null || true
	fi
}

set_traps() {
	trap cleanup EXIT
	trap 'cleanup; exit 129' HUP
	trap 'cleanup; exit 130' INT
	trap 'cleanup; exit 143' TERM
}

# Reads a value from a receipt file: receipt_get <file> <key>
receipt_get() {
	[ -f "$1" ] || return 0
	while IFS= read -r receipt_line || [ -n "$receipt_line" ]; do
		case "$receipt_line" in
			"$2="*)
				printf '%s\n' "${receipt_line#*=}"
				return 0
				;;
		esac
	done <"$1"
	return 0
}
