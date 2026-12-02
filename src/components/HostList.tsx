import { useEffect, useId, useState } from "react";
import { platformNames } from "../lib/instl/commands";
import { primaryDomain, primaryOrigin } from "../lib/instl/hosts";
import type { Action, MachineAction, Platform } from "../lib/instl/request";
import { machineScriptCommand, scriptCommand } from "../lib/instl/urls";
import { normalizeInput, parseRepoInput } from "./CommandBuilder";
import { CopyIcon, detectPlatform, Segmented, useCopy } from "./ui";

/** A script host: either for one repository or for every project on the machine. */
export type HostScript = { scope: "repo"; action: Action } | { scope: "machine"; action: MachineAction };

export type HostRow = HostScript & { text: string; href: string };

const prefixes: Record<Action | MachineAction, string> = { install: "", uninstall: "un.", update: "update.", remove: "un." };

const platforms = ["linux", "macos", "windows"] as const;

/** The full command for a row, or undefined while it still needs a repository. */
function commandFor(script: HostScript, platform: Platform, repo: { owner: string; repo: string } | undefined): string | undefined {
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
 * The script hosts as a list of URLs, aligned on the domain. The repository in
 * the first URL is a text field: what the visitor types there fills every URL
 * that names a repository, and each row copies its full command.
 */
export default function HostList({ hosts }: { hosts: HostRow[] }) {
  const inputId = useId();
  const [input, setInput] = useState("");
  const [platform, setPlatform] = useState<Platform>("linux");

  useEffect(() => setPlatform(detectPlatform()), []);

  const parsed = parseRepoInput(input);
  const invalid = input.trim() !== "" && !parsed;
  const slug = parsed ? `${parsed.owner}/${parsed.repo}` : "OWNER/REPO";
  const editableRow = hosts.find((row) => row.scope === "repo");

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p id={`${inputId}-hint`} aria-live="polite" className={`text-sm ${invalid ? "text-red-600" : "text-muted"}`}>
          {invalid ? "GitHub would not accept that repository name." : "Type your repository into the first URL."}
        </p>
        <Segmented
          label="Platform"
          value={platform}
          size="sm"
          options={platforms.map((value) => ({ value, label: platformNames[value] }))}
          onChange={setPlatform}
        />
      </div>

      <ul className="divide-y divide-border border-y border-border">
        {hosts.map((row) => (
          <li
            key={`${row.scope}-${row.action}`}
            className="group relative grid grid-cols-[7ch_minmax(0,1fr)_auto] items-baseline gap-y-1 py-3 font-mono text-xs has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-4 has-[a:focus-visible]:outline-accent sm:text-sm lg:grid-cols-[7ch_34ch_minmax(0,1fr)_auto] lg:py-4 lg:text-base"
          >
            <span className="text-right text-violet">{prefixes[row.action]}</span>
            <span className="[overflow-wrap:anywhere]">
              <span className="inline-block">{primaryDomain}/</span>
              {row === editableRow ? (
                <span className="inline-block max-w-full">
                  <input
                    id={inputId}
                    type="text"
                    inputMode="url"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    placeholder="OWNER/REPO"
                    value={input}
                    onChange={(event) => setInput(normalizeInput(event.target.value))}
                    aria-label="GitHub repository for these commands"
                    aria-invalid={invalid}
                    aria-describedby={`${inputId}-hint`}
                    style={{ width: `${Math.max(input.length, 10)}ch` }}
                    className="relative z-10 box-content max-w-full rounded-none border-b border-dashed border-accent bg-transparent text-accent caret-accent outline-none placeholder:text-accent/60 hover:border-solid focus:pr-[1ch] focus-visible:border-solid focus-visible:bg-accent/10 aria-invalid:border-red-600 aria-invalid:text-red-600"
                  />
                  /
                </span>
              ) : (
                row.scope === "repo" && (
                  <span className={`inline-block text-accent ${parsed ? "" : "opacity-60"}`}>
                    {slug}
                    <span className="text-fg">/</span>
                  </span>
                )
              )}
              <span className="inline-block text-blue">{platform}</span>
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
