import { describe, expect, it } from "vitest";
import { installUpsert, shouldCount, statsDatabase } from "../../src/lib/stats";

describe("shouldCount", () => {
  it.each([
    ["curl/8.11.1"],
    ["Wget/1.21.4"],
    ["Mozilla/5.0 (Windows NT; Windows NT 10.0; en-US) WindowsPowerShell/5.1.26100.2161"],
    ["Mozilla/5.0 (Windows NT 10.0; Microsoft Windows 10.0.26100; en-US) PowerShell/7.5.0"],
    [null],
  ])("counts %s", (agent) => {
    expect(shouldCount("installer", agent)).toBe(true);
  });

  it.each([
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"],
    ["Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"],
    ["Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)"],
    ["facebookexternalhit/1.1"],
  ])("skips %s", (agent) => {
    expect(shouldCount("installer", agent)).toBe(false);
  });

  it("skips the health check owner", () => {
    expect(shouldCount("Status-Health-Check", "curl/8.11.1")).toBe(false);
  });
});

describe("installUpsert", () => {
  // postgres.js connects lazily, so building the query needs no server.
  const db = statsDatabase("postgres://user:pass@localhost:1/none");

  it("increments the day's counter for the lowercased repository", () => {
    const query = installUpsert(db, {
      owner: "Installer",
      repo: "Demo",
      platform: "windows",
      at: new Date("2026-12-01T23:30:00Z"),
    }).toSQL();
    expect(query.sql).toBe(
      'insert into "installs" ("repo", "platform", "day", "count") values ($1, $2, $3, $4) on conflict ("repo","platform","day") do update set "count" = "installs"."count" + 1',
    );
    expect(query.params).toEqual(["installer/demo", "windows", "2026-12-01", 1]);
  });
});
