// Imports nothing, so the script function decides what counts without
// loading the database driver.

/** Owners whose requests are monitoring traffic, not installs. */
const ignoredOwners = new Set(["status-health-check"]);

const botPattern = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|scanner|monitor/i;

/**
 * Whether a script request counts as an install. Browsers (people reading the
 * script) and crawlers do not count; curl, wget and PowerShell do. PowerShell
 * sends a Mozilla-style user agent that names PowerShell.
 */
export function shouldCount(owner: string, userAgent: string | null): boolean {
  if (ignoredOwners.has(owner.toLowerCase())) return false;
  const agent = userAgent ?? "";
  if (botPattern.test(agent)) return false;
  if (agent.startsWith("Mozilla/") && !/PowerShell/i.test(agent)) return false;
  return true;
}
