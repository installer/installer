import { useEffect, useId, useState } from "react";
import { commandsFor, type PlatformCommand } from "../lib/instl/commands";
import { isValidOwner, isValidRepo, type Platform } from "../lib/instl/request";

const fallbackRepo = { owner: "installer", repo: "demo" };

/**
 * Reads "owner/repo" from what people paste: the short form, a GitHub URL
 * with or without scheme, or a clone URL.
 */
export function parseRepoInput(input: string): { owner: string; repo: string } | undefined {
  const cleaned = input
    .trim()
    .replace(/^git@github\.com:/, "")
    .replace(/^(https?:\/\/)?(www\.)?github\.com\//, "")
    .replace(/\.git$/, "");
  const [owner = "", repo = ""] = cleaned.split("/");
  return isValidOwner(owner) && isValidRepo(repo) ? { owner, repo } : undefined;
}

/**
 * Colors the parts of a command a reader has to recognize: the repository in
 * the accent, the platform in blue, the shell plumbing around them muted.
 */
function CommandText({ command }: { command: string }) {
  const match = /^(.*?)(https?:\/\/[^/]+\/)([^/]+\/[^/]+)\/([^/\s?]+)(.*)$/.exec(command);
  if (!match) return <>{command}</>;
  const [, program, origin, repository, platform, rest] = match;
  return (
    <>
      <span className="text-muted">{program}</span>
      {origin}
      <span className="font-semibold text-accent">{repository}</span>/<span className="text-blue">{platform}</span>
      <span className="text-muted">{rest}</span>
    </>
  );
}

function detectPlatform(): Platform {
  const agent = navigator.userAgent;
  if (/Windows/i.test(agent)) return "windows";
  if (/Mac OS X|Macintosh/i.test(agent)) return "macos";
  return "linux";
}

export default function CommandBuilder() {
  const inputId = useId();
  const [input, setInput] = useState("");
  const [platform, setPlatform] = useState<Platform>("linux");
  const [copied, setCopied] = useState(false);

  useEffect(() => setPlatform(detectPlatform()), []);

  const parsed = parseRepoInput(input);
  const target = parsed ?? fallbackRepo;
  const invalid = input.trim() !== "" && !parsed;
  const commands = commandsFor(target.owner, target.repo);
  const current = commands.find((c) => c.platform === platform) as PlatformCommand;

  async function copy() {
    await navigator.clipboard.writeText(current.command);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="w-full">
      <label htmlFor={inputId} className="text-sm font-medium">
        GitHub repository
      </label>
      <input
        id={inputId}
        type="text"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        placeholder="owner/repo or a GitHub URL"
        value={input}
        onChange={(event) => setInput(event.target.value)}
        aria-invalid={invalid}
        aria-describedby={`${inputId}-hint`}
        className="mt-2 h-11 w-full rounded-lg border border-border bg-bg px-3 font-mono text-sm outline-none placeholder:text-subtle focus-visible:border-fg focus-visible:outline-none aria-invalid:border-red-600"
      />
      <p id={`${inputId}-hint`} className="mt-2 min-h-5 text-sm text-muted">
        {invalid ? "That is not an owner/repo name GitHub would accept." : parsed ? "" : "Showing the demo repository until you enter one."}
      </p>

      <div className="mt-4 flex items-center justify-between gap-4">
        <div role="tablist" aria-label="Platform" className="inline-flex rounded-lg border border-border p-0.5">
          {commands.map((c) => (
            <button
              key={c.platform}
              type="button"
              role="tab"
              aria-selected={c.platform === platform}
              onClick={() => setPlatform(c.platform)}
              className="rounded-md px-3 py-1.5 text-sm text-muted transition-colors hover:text-fg aria-selected:bg-surface aria-selected:text-fg aria-selected:shadow-[inset_0_0_0_1px_var(--border)]"
            >
              {c.name}
            </button>
          ))}
        </div>
        <a href={`/${target.owner}/${target.repo}`} className="text-sm text-muted hover:text-fg">
          Install stats
        </a>
      </div>

      <div className="relative mt-3 rounded-lg border border-border bg-surface">
        <code className="scrollbar-none block overflow-x-auto py-3.5 pr-14 pl-4 font-mono text-[13px] whitespace-nowrap">
          <span className="text-subtle select-none">{platform === "windows" ? "> " : "$ "}</span>
          <CommandText command={current.command} />
        </code>
        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center rounded-r-lg bg-linear-to-r from-transparent to-surface to-35% pr-1.5 pl-5">
          <button
            type="button"
            onClick={copy}
            aria-label={copied ? "Copied" : "Copy the command"}
            title="Copy"
            className="pointer-events-auto inline-flex size-9 items-center justify-center rounded-md text-muted transition-colors hover:bg-bg hover:text-fg"
          >
            {copied ? (
              <svg className="size-4 text-accent" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M3 8.5l3 3 7-7" />
              </svg>
            ) : (
              <svg className="size-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
                <path d="M10.5 3.5v-.5a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" />
              </svg>
            )}
          </button>
        </div>
      </div>
      <p className="mt-3 text-sm text-muted">
        {platform === "windows" ? "Run it in PowerShell." : "Run it in a terminal."}{" "}
        <a href={current.url} className="underline decoration-border underline-offset-4 hover:text-fg hover:decoration-fg">
          Read the script first
        </a>
        .
      </p>
    </div>
  );
}
