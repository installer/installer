import { useEffect, useId, useState } from "react";
import { platformNames } from "../lib/instl/commands";
import { primaryDomain, primaryOrigin } from "../lib/instl/hosts";
import { commandPlatforms, scriptFile, type Action, type CommandPlatform, type MachineAction } from "../lib/instl/request";
import { machineScriptCommand, scriptCommand } from "../lib/instl/urls";
import { normalizeInput, parseRepoInput } from "./CommandBuilder";
import { useRepoInput } from "./repoInput";
import { CopyIcon, detectPlatform, Segmented, useCopy } from "./ui";

/** A script host: either for one repository or for every project on the machine. */
export type HostScript = { scope: "repo"; action: Action } | { scope: "machine"; action: MachineAction };

export type HostRow = HostScript & { text: string; href: string };

const prefixes: Record<Action | MachineAction, string> = { install: "", uninstall: "un.", update: "update.", remove: "un." };

/** The full command for a row, or undefined while it still needs a repository. */
function commandFor(script: HostScript, platform: CommandPlatform, repo: { owner: string; repo: string } | undefined): string | undefined {
  if (script.scope === "machine") return machineScriptCommand({ action: script.action, platform, origin: primaryOrigin });
  if (!repo) return undefined;
  return scriptCommand({ ...repo, platform, action: script.action, verbose: false, origin: primaryOrigin });
}

function CopyButton({ command }: { command: string | undefined }) {
  const [copied, copy] = useCopy();

  return (
    <button
      type="button"
      onClick={() => command && copy(command)}
      disabled={!command}
      aria-label={copied ? "Copied" : command ? `Copy ${command}` : "Enter a repository to copy this command"}
      title={command ? "Copy the command" : "Enter a repository first"}
      className="relative z-10 inline-flex size-9 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface hover:text-fg disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted"
    >
      <CopyIcon copied={copied} className="size-4" />
    </button>
  );
}

/**
 * The script hosts as a list of URLs, aligned on the domain, with a field that
 * puts the visitor's repository in place of YOUR/REPO and a copy button for
 * each full command.
 */
export default function HostList({ hosts }: { hosts: HostRow[] }) {
  const inputId = useId();
  const [input, setInput] = useRepoInput();
  const [platform, setPlatform] = useState<CommandPlatform>("unix");

  useEffect(() => setPlatform(detectPlatform()), []);

  const parsed = parseRepoInput(input);
  const invalid = input.trim() !== "" && !parsed;
  const slug = parsed ? `${parsed.owner}/${parsed.repo}` : "YOUR/REPO";

  return (
    <>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="w-full max-w-sm">
          <label htmlFor={inputId} className="sr-only">
            GitHub repository for the commands below
          </label>
          <div className="flex h-10 items-center rounded-md border border-border bg-bg pl-3 font-mono text-sm transition-colors focus-within:border-fg has-aria-invalid:border-red-600">
            <span className="text-subtle select-none" aria-hidden="true">
              github.com/
            </span>
            <input
              id={inputId}
              type="text"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder="your/repo"
              value={input}
              onChange={(event) => setInput(normalizeInput(event.target.value))}
              aria-invalid={invalid}
              aria-describedby={`${inputId}-hint`}
              className="h-full min-w-0 flex-1 bg-transparent pr-3 text-fg outline-none placeholder:text-subtle focus-visible:outline-none"
            />
          </div>
          <p id={`${inputId}-hint`} aria-live="polite" className={`mt-1.5 text-[13px] ${invalid ? "text-red-600" : "text-muted"}`}>
            {invalid ? "GitHub would not accept that repository name." : "Fills in YOUR/REPO in the commands below."}
          </p>
        </div>
        <Segmented
          label="Platform"
          value={platform}
          size="sm"
          options={commandPlatforms.map((value) => ({ value, label: platformNames[value] }))}
          onChange={setPlatform}
        />
      </div>

      <ul className="divide-y divide-border border-y border-border">
        {hosts.map((row) => (
          <li
            key={`${row.scope}-${row.action}`}
            className="group relative grid grid-cols-[7ch_minmax(0,1fr)_auto] items-baseline gap-y-1 py-3 font-mono text-xs has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-4 has-[a:focus-visible]:outline-accent sm:text-sm lg:grid-cols-[7ch_36ch_minmax(0,1fr)_auto] lg:py-4 lg:text-base"
          >
            <span className="text-right text-violet">{prefixes[row.action]}</span>
            <span className="[overflow-wrap:anywhere]">
              <span className="inline-block">{primaryDomain}/</span>
              {row.scope === "repo" && (
                <span className={`inline-block text-accent ${parsed ? "" : "opacity-60"}`}>
                  {slug}
                  <span className="text-fg">/</span>
                </span>
              )}
              <span className="inline-block text-blue">{scriptFile(platform)}</span>
            </span>
            <a
              href={row.href}
              className="col-span-2 col-start-2 font-sans text-sm leading-relaxed text-muted outline-none group-hover:text-fg after:absolute after:inset-0 lg:col-span-1 lg:col-start-3 lg:row-start-1 lg:pl-12 lg:text-base"
            >
              {row.text}
            </a>
            <span className="col-start-3 row-start-1 self-center pl-2 lg:col-start-4">
              <CopyButton command={commandFor(row, platform, parsed)} />
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
