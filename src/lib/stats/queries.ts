import { and, countDistinct, desc, eq, gte, inArray, like, sql, sum, type SQL } from "drizzle-orm";
import { scriptPlatforms, type ScriptPlatform } from "../instl";
import type { StatsDatabase } from "./client";
import { installs } from "./schema";

/**
 * Counts per script platform: "unix" for install.sh, which serves Linux and
 * macOS alike, and linux, macos and windows for the routes that name them.
 */
export type PlatformCounts = Record<ScriptPlatform, number>;

export interface DailyCount {
  /** UTC date, YYYY-MM-DD. */
  day: string;
  count: number;
  platforms: PlatformCounts;
}

export interface RepoTotal {
  /** Lowercased "owner/repo". */
  repo: string;
  count: number;
}

/** Installs of one period, in total and per platform. */
export interface PeriodCounts {
  installs: number;
  platforms: PlatformCounts;
}

/** Installs of the last 7 and the last 30 days, both including today. */
export interface RecentCounts {
  week: PeriodCounts;
  month: PeriodCounts;
}

export interface SiteStats {
  total: number;
  platforms: PlatformCounts;
  recent: RecentCounts;
  repositories: number;
  top: RepoTotal[];
  daily: DailyCount[];
}

export interface OwnerStats extends SiteStats {
  /** Lowercased owner name. */
  owner: string;
}

export interface RepoStats {
  repo: string;
  total: number;
  platforms: PlatformCounts;
  recent: RecentCounts;
  daily: DailyCount[];
}

/**
 * Repositories need this many installs before search engines may index their
 * page and the sitemap lists it. Anyone can request a script for any name, so
 * the threshold keeps typos and spam out of search results.
 */
export const indexThreshold = 10;

/** Days covered by the daily series. */
export const historyDays = 90;

function isScriptPlatform(value: string): value is ScriptPlatform {
  return (scriptPlatforms as readonly string[]).includes(value);
}

function emptyPlatforms(): PlatformCounts {
  return Object.fromEntries(scriptPlatforms.map((platform) => [platform, 0])) as PlatformCounts;
}

function toPlatformCounts(rows: { platform: string; count: string | number | null }[]): PlatformCounts {
  const result = emptyPlatforms();
  for (const row of rows) {
    if (isScriptPlatform(row.platform)) {
      result[row.platform] += Number(row.count ?? 0);
    }
  }
  return result;
}

/** UTC date `days - 1` days before `today`, so the window includes today. */
export function windowStart(days: number, today = new Date()): string {
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - (days - 1)));
  return start.toISOString().slice(0, 10);
}

/** Sums rows of one day per platform into days, fills missing days with zero, oldest first, ending today. */
export function fillDays(rows: { day: string; platform: string; count: string | number | null }[], days: number, today = new Date()): DailyCount[] {
  const byDay = Map.groupBy(rows, (row) => row.day);
  const start = new Date(`${windowStart(days, today)}T00:00:00Z`);
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    const counts = toPlatformCounts(byDay.get(day) ?? []);
    return { day, count: Object.values(counts).reduce((a, b) => a + b, 0), platforms: counts };
  });
}

/** Sums the last `days` entries of a daily series. */
function sumDays(daily: DailyCount[], days: number): PeriodCounts {
  const counts = emptyPlatforms();
  for (const day of daily.slice(-days)) {
    for (const platform of scriptPlatforms) counts[platform] += day.platforms[platform];
  }
  return { installs: Object.values(counts).reduce((a, b) => a + b, 0), platforms: counts };
}

/** The week and month counts of a daily series that ends today, as fillDays returns it. */
export function recentCounts(daily: DailyCount[]): RecentCounts {
  return { week: sumDays(daily, 7), month: sumDays(daily, 30) };
}

/** Repositories by total installs, most installed first, all of them when `limit` is null. */
function ranking(db: Pick<StatsDatabase, "select">, where: SQL | undefined, limit: number | null) {
  const repoTotal = sum(installs.count).mapWith(Number);
  const query = db.select({ repo: installs.repo, count: repoTotal }).from(installs).where(where).groupBy(installs.repo).orderBy(desc(repoTotal), installs.repo);
  return limit === null ? query : query.limit(limit);
}

/**
 * Totals, recent counts, ranking and daily series of all installs, or of the
 * repositories that `where` selects.
 */
async function aggregateStats(db: Pick<StatsDatabase, "select">, where: SQL | undefined, { topLimit, today }: { topLimit: number | null; today: Date }): Promise<SiteStats> {
  const since = windowStart(historyDays, today);
  const [platformRows, repoCount, topRows, dailyRows] = await Promise.all([
    db.select({ platform: installs.platform, count: sum(installs.count) }).from(installs).where(where).groupBy(installs.platform),
    db.select({ value: countDistinct(installs.repo) }).from(installs).where(where),
    ranking(db, where, topLimit),
    db
      .select({ day: installs.day, platform: installs.platform, count: sum(installs.count) })
      .from(installs)
      .where(and(where, gte(installs.day, since)))
      .groupBy(installs.day, installs.platform),
  ]);
  const platformCounts = toPlatformCounts(platformRows);
  const daily = fillDays(dailyRows, historyDays, today);
  return {
    total: Object.values(platformCounts).reduce((a, b) => a + b, 0),
    platforms: platformCounts,
    recent: recentCounts(daily),
    repositories: repoCount[0]?.value ?? 0,
    top: topRows.map((row) => ({ repo: row.repo, count: row.count })),
    daily,
  };
}

interface StatsOptions {
  /** Repositories in the ranking, or null for all of them. */
  topLimit?: number | null;
  today?: Date;
}

export async function getSiteStats(db: StatsDatabase, { topLimit = 50, today = new Date() }: StatsOptions = {}): Promise<SiteStats> {
  return aggregateStats(db, undefined, { topLimit, today });
}

/** The stats of every repository of one owner. */
export async function getOwnerStats(db: Pick<StatsDatabase, "select">, owner: string, { topLimit = 50, today = new Date() }: StatsOptions = {}): Promise<OwnerStats> {
  // Owner names hold only letters, digits and hyphens, so the pattern needs no escaping.
  const stats = await aggregateStats(db, like(installs.repo, `${owner.toLowerCase()}/%`), { topLimit, today });
  return { owner: owner.toLowerCase(), ...stats };
}

export async function getTotal(db: StatsDatabase): Promise<number> {
  const [row] = await db.select({ value: sum(installs.count).mapWith(Number) }).from(installs);
  return row?.value ?? 0;
}

export async function getRepoStats(db: StatsDatabase, owner: string, repo: string, { today = new Date() } = {}): Promise<RepoStats> {
  const slug = `${owner}/${repo}`.toLowerCase();
  const since = windowStart(historyDays, today);
  const [platformRows, dailyRows] = await Promise.all([
    db
      .select({ platform: installs.platform, count: sum(installs.count) })
      .from(installs)
      .where(eq(installs.repo, slug))
      .groupBy(installs.platform),
    db
      .select({ day: installs.day, platform: installs.platform, count: sum(installs.count) })
      .from(installs)
      .where(and(eq(installs.repo, slug), gte(installs.day, since)))
      .groupBy(installs.day, installs.platform),
  ]);
  const platformCounts = toPlatformCounts(platformRows);
  const daily = fillDays(dailyRows, historyDays, today);
  return {
    repo: slug,
    total: Object.values(platformCounts).reduce((a, b) => a + b, 0),
    platforms: platformCounts,
    recent: recentCounts(daily),
    daily,
  };
}

/** Installs in each window badges offer: all time, the last 30 days and the last 7. */
export interface WindowCounts {
  all: number;
  month: number;
  week: number;
}

/**
 * Window counts for all platforms together and for each one. Unlike in
 * PlatformCounts, "unix" counts every Linux and macOS install, so a badge for
 * it includes the older /linux and /macos URLs.
 */
export type BadgeCounts = Record<"all" | ScriptPlatform, WindowCounts>;

/**
 * Every count a badge can show for a repository, or for all installs when
 * target is undefined, in one query.
 */
export async function getBadgeCounts(db: StatsDatabase, target?: { owner: string; repo: string }, { today = new Date() } = {}): Promise<BadgeCounts> {
  const windowSum = (days: number) => sql<string | null>`sum(${installs.count}) filter (where ${installs.day} >= ${windowStart(days, today)})`;
  const query = db
    .select({ platform: installs.platform, all: sum(installs.count), month: windowSum(30), week: windowSum(7) })
    .from(installs)
    .groupBy(installs.platform);
  const rows = await (target ? query.where(eq(installs.repo, `${target.owner}/${target.repo}`.toLowerCase())) : query);
  const counts = Object.fromEntries(["all", ...scriptPlatforms].map((key) => [key, { all: 0, month: 0, week: 0 }])) as BadgeCounts;
  for (const row of rows) {
    const platform = row.platform;
    if (!isScriptPlatform(platform)) continue;
    for (const window of ["all", "month", "week"] as const) {
      const value = Number(row[window] ?? 0);
      counts[platform][window] += value;
      if (platform === "linux" || platform === "macos") counts.unix[window] += value;
      counts.all[window] += value;
    }
  }
  return counts;
}

/** Days of the trending window, compared with the same number of days before it. */
export const trendingDays = 7;

/**
 * Damps the growth of repositories with few installs before the window, so a
 * jump from 1 to 12 installs does not outrank one from 300 to 900.
 */
const trendingDamping = 10;

export interface TrendingRepo {
  /** Lowercased "owner/repo". */
  repo: string;
  /** Installs in the last `trendingDays` days, including today. */
  count: number;
  /** Installs in the `trendingDays` days before that. */
  previous: number;
  /** One entry per day of both windows, oldest first. */
  daily: DailyCount[];
}

/**
 * Repositories whose installs grew the most in the last `trendingDays` days
 * over the days before them. Growth is the ratio of the window to the damped
 * previous window.
 */
export async function getTrending(db: Pick<StatsDatabase, "select">, { limit = 10, today = new Date() } = {}): Promise<TrendingRepo[]> {
  const since = windowStart(trendingDays, today);
  const previousSince = windowStart(2 * trendingDays, today);
  const current = sql<string | null>`sum(${installs.count}) filter (where ${installs.day} >= ${since})`;
  const previous = sql<string | null>`coalesce(sum(${installs.count}) filter (where ${installs.day} < ${since}), 0)`;
  const ranked = await db
    .select({ repo: installs.repo, count: current.mapWith(Number), previous: previous.mapWith(Number) })
    .from(installs)
    .where(gte(installs.day, previousSince))
    .groupBy(installs.repo)
    .having(sql`${current} > ${previous}`)
    .orderBy(sql`${current}::float / (${previous} + ${trendingDamping}) desc`, desc(current), installs.repo)
    .limit(limit);
  if (ranked.length === 0) return [];
  const dailyRows = await db
    .select({ repo: installs.repo, day: installs.day, platform: installs.platform, count: sum(installs.count) })
    .from(installs)
    .where(and(inArray(installs.repo, ranked.map((row) => row.repo)), gte(installs.day, previousSince)))
    .groupBy(installs.repo, installs.day, installs.platform);
  const byRepo = Map.groupBy(dailyRows, (row) => row.repo);
  return ranked.map((row) => ({ ...row, daily: fillDays(byRepo.get(row.repo) ?? [], 2 * trendingDays, today) }));
}

/** Repositories for the sitemap: every one past the index threshold. */
export async function getListedRepos(db: StatsDatabase): Promise<string[]> {
  const rows = await db
    .select({ repo: installs.repo })
    .from(installs)
    .groupBy(installs.repo)
    .having(gte(sum(installs.count), indexThreshold))
    .orderBy(installs.repo);
  return rows.map((row) => row.repo);
}

/** Totals per "owner/repo/platform" key, the shape of the legacy /api/v1/stats. */
export async function getLegacyStats(db: StatsDatabase): Promise<Record<string, number>> {
  const rows = await db
    .select({ repo: installs.repo, platform: installs.platform, count: sum(installs.count).mapWith(Number) })
    .from(installs)
    .groupBy(installs.repo, installs.platform)
    .orderBy(installs.repo, installs.platform);
  return Object.fromEntries(rows.map((row) => [`${row.repo}/${row.platform}`, row.count]));
}
