export { statsDatabase, type StatsDatabase } from "./client";
export { countInstall, installUpsert, type InstallEvent } from "./count";
export { shouldCount } from "./countable";
export { installs } from "./schema";
export {
  fillDays,
  getBadgeCounts,
  getLegacyStats,
  getListedRepos,
  getRepoStats,
  getSiteStats,
  getTotal,
  historyDays,
  listingThreshold,
  recentCounts,
  windowStart,
  type BadgeCounts,
  type DailyCount,
  type PeriodCounts,
  type PlatformCounts,
  type RecentCounts,
  type RepoStats,
  type RepoTotal,
  type SiteStats,
  type WindowCounts,
} from "./queries";
export { compactCount, fullCount, platformShade } from "./format";
