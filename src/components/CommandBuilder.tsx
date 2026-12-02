import { useEffect, useId, useState, type FormEvent } from "react";
import { commandsFor, type PlatformCommand } from "../lib/instl/commands";
import { isValidOwner, isValidRepo, type Platform } from "../lib/instl/request";
import { Corners, detectPlatform, Segmented } from "./ui";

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

/**
 * Turns a pasted GitHub URL into "owner/repo" as soon as it parses, so the
 * field keeps reading as the path after "installer.dev/".
 */
function normalizeInput(value: string): string {
  if (!/github\.com/.test(value)) return value;
  const parsed = parseRepoInput(value);
  return parsed ? `${parsed.owner}/${parsed.repo}` : value;
}

export default function CommandBuilder() {
  const inputId = useId();
  const [input, setInput] = useState("");
  const [platform, setPlatform] = useState<Platform>("linux");
  const [copied, setCopied] = useState(false);

  useEffect(() => setPlatform(detectPlatform()), []);

  const parsed = parseRepoInput(input);
  const target = parsed ?? fallbackRepo;
  const slug = `${target.owner}/${target.repo}`;
  const empty = input.trim() === "";
  const invalid = !empty && !parsed;
  const commands = commandsFor(target.owner, target.repo);
  const current = commands.find((c) => c.platform === platform) as PlatformCommand;

  async function copy() {
    await navigator.clipboard.writeText(current.command);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  function openPage(event: FormEvent) {
    event.preventDefault();
    if (!invalid) window.location.assign(`/${slug}`);
  }

  return (
    <div className="w-full">
      <div className="relative border border-border bg-bg">
        <Corners />

        <form
          onSubmit={openPage}
          className="flex items-center gap-2 border-b border-border py-2 pr-2 pl-4 transition-shadow focus-within:shadow-[inset_0_-2px_0_var(--accent)] has-aria-invalid:shadow-[inset_0_-2px_0_var(--color-red-600)] sm:pl-5"
        >
          <label htmlFor={inputId} className="sr-only">
            GitHub repository
          </label>
          <span className="-mr-2 hidden shrink-0 font-mono text-base text-muted select-none sm:inline sm:text-lg" aria-hidden="true">
            installer.dev/
          </span>
          <input
            id={inputId}
            type="text"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="owner/repo"
            value={input}
            onChange={(event) => setInput(normalizeInput(event.target.value))}
            aria-invalid={invalid}
            aria-describedby={`${inputId}-hint`}
            className="h-12 min-w-0 flex-1 bg-transparent font-mono text-base text-fg outline-none placeholder:text-subtle focus-visible:outline-none sm:text-lg"
          />
          <span className="group/open relative shrink-0">
            <button
              type="submit"
              disabled={invalid}
              aria-describedby={empty ? `${inputId}-open-tip` : undefined}
              className="h-10 rounded-md bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              {empty ? "Open demo" : "Open page"}
            </button>
            {empty && (
              <span
                id={`${inputId}-open-tip`}
                role="tooltip"
                className="pointer-events-none absolute top-full right-0 z-10 mt-2 hidden rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs whitespace-nowrap text-muted shadow-sm group-hover/open:block group-has-focus-visible/open:block"
              >
                Enter a repository to open its page
              </span>
            )}
          </span>
        </form>

        <div className="px-4 pt-4 pb-5 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <Segmented
              label="Platform"
              value={platform}
              size="sm"
              options={commands.map((c) => ({ value: c.platform, label: c.name }))}
              onChange={setPlatform}
            />
            <p id={`${inputId}-hint`} aria-live="polite" className={`text-[13px] ${invalid ? "text-red-600" : "text-muted"}`}>
              {invalid ? "GitHub would not accept that name." : parsed ? "" : "Paste owner/repo or a GitHub URL."}
            </p>
          </div>

          <div className="relative mt-3 rounded-md border border-border bg-surface">
            <code className="scrollbar-none block overflow-x-auto py-3 pr-14 pl-3.5 font-mono text-[13px] whitespace-nowrap">
              <span className="text-subtle select-none">{platform === "windows" ? "> " : "$ "}</span>
              <CommandText command={current.command} />
            </code>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center rounded-r-md bg-linear-to-r from-transparent to-surface to-35% pr-1 pl-5">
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
          <p className="mt-2.5 text-[13px] text-muted">
            {platform === "windows" ? "Run it in PowerShell." : "Run it in a terminal."}{" "}
            <a href={current.url} target="_blank" rel="noopener" className="underline decoration-border underline-offset-4 hover:text-fg hover:decoration-fg">
              Read the script first
            </a>
            .
          </p>
        </div>

        <a
          href={`/${slug}`}
          className="group flex items-center gap-4 border-t border-border px-4 py-4 transition-colors hover:bg-surface focus-visible:bg-surface focus-visible:outline-offset-[-2px] sm:px-5"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-sm">
              <span className="font-medium">Repository page</span>{" "}
              <span className="font-mono text-[13px] text-muted [overflow-wrap:anywhere]">
                /<span className="text-accent">{slug}</span>
              </span>
            </span>
            <span className="mt-1 block text-[13px] leading-relaxed text-muted">
              Pin a version, set up a GitHub Actions step, see install counts and make a README badge.
            </span>
          </span>
          <svg
            className="size-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-fg motion-reduce:transition-none"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <path d="M6 3.5l4.5 4.5L6 12.5" />
          </svg>
        </a>
      </div>
    </div>
  );
}
