export { statsDatabase, type StatsDatabase } from "./client";
export { countInstall, installUpsert, type InstallEvent } from "./count";
export { shouldCount } from "./countable";
export { installs } from "./schema";
export {
  fillDays,
  getBadgeCounts,
  getLegacyStats,
  getListedRepos,
  getOwnerStats,
  getRepoStats,
  getSiteStats,
  getTotal,
  getTrending,
  historyDays,
  listingThreshold,
  recentCounts,
  trendingDays,
  windowStart,
  type BadgeCounts,
  type DailyCount,
  type OwnerStats,
  type PeriodCounts,
  type PlatformCounts,
  type RecentCounts,
  type RepoStats,
  type RepoTotal,
  type SiteStats,
  type TrendingRepo,
  type WindowCounts,
} from "./queries";
export { compactCount, fullCount, groupCounts, platformGroups, platformShade } from "./format";
