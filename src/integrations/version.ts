import { execFileSync } from "node:child_process";

/**
 * The version the script headers print: the short commit hash and the commit
 * date in UTC, "9b595c1 - 2026-12-02-014610". Reads the git checkout, and
 * falls back to Vercel's system environment and the GitHub API where the build
 * has no git history. Without either, the version is "unknown".
 */
export async function buildVersion(): Promise<string> {
  const commit = gitCommit() ?? (await vercelCommit());
  if (!commit) return "unknown";
  const sha = commit.sha.slice(0, 7);
  return commit.date ? `${sha} - ${formatDate(commit.date)}` : sha;
}

interface Commit {
  sha: string;
  date?: Date;
}

function gitCommit(): Commit | undefined {
  try {
    const [sha, date] = execFileSync("git", ["log", "-1", "--format=%H%n%cI"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
      .trim()
      .split("\n");
    return sha && date ? { sha, date: new Date(date) } : undefined;
  } catch {
    return undefined;
  }
}

async function vercelCommit(): Promise<Commit | undefined> {
  const { VERCEL_GIT_COMMIT_SHA: sha, VERCEL_GIT_REPO_OWNER: owner, VERCEL_GIT_REPO_SLUG: repo } = process.env;
  if (!sha) return undefined;
  if (!owner || !repo) return { sha };
  try {
    const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/commits/${sha}`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "installer.dev" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return { sha };
    const body = (await response.json()) as { commit?: { committer?: { date?: string } } };
    const date = body.commit?.committer?.date;
    return { sha, date: date ? new Date(date) : undefined };
  } catch {
    return { sha };
  }
}

/** Formats a date as "yyyy-mm-dd-hhmmss" in UTC. */
function formatDate(date: Date): string {
  const [day, time] = date.toISOString().split("T") as [string, string];
  return `${day}-${time.slice(0, 8).replaceAll(":", "")}`;
}
