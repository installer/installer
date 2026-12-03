#!/usr/bin/env bash
# Replaces the installs in the local Postgres from compose.yaml with mock data.
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source-path=SCRIPTDIR source=lib.sh
source "${script_dir}/lib.sh"

usage() {
	cat <<-EOF
		Usage: $(basename "$0") [options]

		Deletes every install in the local Postgres from compose.yaml and fills it
		with mock daily counts up to today: repositories that grow, shrink or spike
		in the last week, owners with several repositories, and a few repositories
		below the listing threshold. The same --days always gives the same counts.

		The script only talks to the compose container, never to DATABASE_URL.
		Start it and apply the migrations first, or run "task db:seed", which does both.

		Options:
		      --days <n>     Days of history, ending today (default: 400)
		  -h, --help         Show this help
		  -v, --verbose      Print what is happening in detail
		  -n, --dry-run      Show write operations without running them
	EOF
}

# The mock data. psql fills in :days. setseed makes random() repeatable within
# the session. The day series ends at today in UTC, the container's time zone
# and the one the app counts in.
seed_sql() {
	cat <<-'SQL'
		\set ON_ERROR_STOP on
		begin;
		select setseed(0.42) \g /dev/null
		truncate installs;

		-- base: installs per day today; growth: change per year (1 doubles about
		-- every 8 months, negative shrinks); windows: weight of the Windows share;
		-- spike: factor on the last 7 days, for the trending list.
		with repos(repo, base, growth, windows, spike) as (
		  values
		    ('astral-sh/uv', 220.0, 2.5, 1.0, 1.0),
		    ('astral-sh/ruff', 90, 1.2, 1.0, 1.0),
		    ('oven-sh/bun', 150, 1.0, 1.2, 1.0),
		    ('cli/cli', 120, 0.2, 1.0, 1.0),
		    ('neovim/neovim', 100, 0.3, 0.6, 1.0),
		    ('burntsushi/ripgrep', 90, 0.0, 1.0, 1.0),
		    ('junegunn/fzf', 80, 0.1, 0.5, 1.0),
		    ('sharkdp/bat', 70, -0.2, 0.8, 1.0),
		    ('sharkdp/fd', 50, -0.1, 0.8, 1.0),
		    ('sharkdp/hyperfine', 12, 0.4, 0.5, 1.0),
		    ('jesseduffield/lazygit', 60, 0.5, 0.7, 3.5),
		    ('starship/starship', 55, 0.3, 2.0, 1.0),
		    ('helix-editor/helix', 40, 1.5, 0.5, 1.0),
		    ('ajeetdsouza/zoxide', 35, 0.6, 1.0, 1.0),
		    ('eza-community/eza', 30, 0.8, 0.0, 1.0),
		    ('charmbracelet/gum', 25, 0.4, 0.7, 1.0),
		    ('charmbracelet/glow', 20, -0.3, 0.7, 1.0),
		    ('charmbracelet/vhs', 8, 0.2, 0.5, 6.0),
		    ('installer/demo', 30, 0.5, 1.0, 1.0),
		    ('dandavison/delta', 15, -0.5, 0.6, 1.0),
		    ('pterm/pterm-cli', 0.2, 0.0, 1.0, 1.0)
		),
		platforms(platform, share) as (
		  values ('unix', 0.40), ('linux', 0.30), ('macos', 0.15), ('windows', 0.15)
		),
		days(day, age) as (
		  select current_date - age, age from generate_series(0, :days - 1) as age
		),
		counts as (
		  select
		    r.repo,
		    p.platform,
		    d.day,
		    -- Adding random() before floor rounds stochastically, which keeps small
		    -- expectations from always rounding down to zero.
		    floor(
		      r.base
		      * p.share * case when p.platform = 'windows' then r.windows else 1 end
		      * exp(-r.growth * ln(2) * d.age / 250.0)
		      * case when extract(isodow from d.day) in (6, 7) then 0.6 else 1 end
		      * case when d.age < 7 then r.spike else 1 end
		      * (0.75 + 0.5 * random())
		      + random()
		    )::int as count
		  from repos r
		  cross join platforms p
		  cross join days d
		)
		insert into installs (repo, platform, day, count)
		select repo, platform, day, count from counts where count > 0;

		-- Below the listing threshold, like typos and one-off requests in production.
		insert into installs (repo, platform, day, count)
		values
		  ('installer/dmeo', 'linux', current_date - 3, 2),
		  ('installer/dmeo', 'unix', current_date - 41, 1),
		  ('someone/does-not-exist', 'windows', current_date - 12, 1),
		  ('cli/cil', 'macos', current_date, 3);

		commit;

		select count(*) as rows, count(distinct repo) as repositories, sum(count) as installs from installs;
	SQL
}

main() {
	local days=400

	while [[ $# -gt 0 ]]; do
		case "$1" in
		--days)
			[[ $# -ge 2 ]] || die "--days needs a value"
			days="$2"
			shift
			;;
		-h | --help)
			usage
			exit 0
			;;
		-v | --verbose) verbose=1 ;;
		-n | --dry-run) dry_run=1 ;;
		*) die "Unknown option: $1" ;;
		esac
		shift
	done

	[[ $days =~ ^[1-9][0-9]*$ ]] || die "--days must be a positive whole number, got: ${days}"

	need docker
	cd "${script_dir}/.."
	need_file compose.yaml

	local container
	container="$(docker compose ps --status running --quiet postgres)"
	[[ -n $container ]] || die "The local Postgres is not running. Start it with: task db:up"
	debug "container: ${container}"

	section "Seeding the local database"
	status info "History" "${days} days, ending today"
	if ((verbose)); then
		seed_sql | sed 's/^/    /'
	fi

	run docker compose exec --no-TTY postgres \
		psql --username=instl --dbname=instl --quiet --variable="days=${days}" < <(seed_sql)

	((dry_run)) || success "Replaced the installs with mock data"
}

main "$@"
