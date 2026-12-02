import { useEffect, useId, useRef, useState } from "react";
import { commandParts, joinParts, platformNames, type CommandPart, type ScriptEnv } from "../lib/instl/commands";
import { domains, primaryDomain, type Domain } from "../lib/instl/hosts";
import { isValidVersion, platforms, type Action, type Platform } from "../lib/instl/request";
import { scriptUrl } from "../lib/instl/urls";
import { Checkbox, Corners, CopyButton, detectPlatform, Field, Segmented } from "./ui";

type Format = "terminal" | "actions";
type PathMode = "ask" | "all" | "current" | "no";

interface Props {
  owner: string;
  repo: string;
}

const partColors: Record<CommandPart["kind"], string> = {
  shell: "text-muted",
  origin: "",
  repo: "font-semibold text-accent",
  platform: "text-blue",
  option: "text-violet",
};

/**
 * Renders command parts in their colors. The parts produced by the setting
 * changed last flash once, so the reader sees what the setting did.
 */
function Parts({ parts, changed }: { parts: CommandPart[]; changed: { source: string; serial: number } | undefined }) {
  return parts.map((part, i) => {
    const flash = changed && part.source === changed.source;
    return (
      <span key={flash ? `${i}-${changed.serial}` : i} className={`${partColors[part.kind]} ${flash ? "flash" : ""}`}>
        {part.text}
      </span>
    );
  });
}

/** A GitHub Actions step as lines. The run line is the command without its variables. */
function actionsLines(owner: string, repo: string, platform: Platform, run: CommandPart[], env: ScriptEnv) {
  const lines: { indent: string; key: string; parts: CommandPart[] }[] = [
    { indent: "- ", key: "name", parts: [{ text: `Install ${owner}/${repo}`, kind: "origin" }] },
  ];
  if (platform === "windows") lines.push({ indent: "  ", key: "shell", parts: [{ text: "pwsh", kind: "origin" }] });
  lines.push({ indent: "  ", key: "run", parts: run });
  if (env.length > 0) {
    lines.push({ indent: "  ", key: "env", parts: [] });
    for (const [name, value] of env) {
      lines.push({ indent: "    ", key: name, parts: [{ text: `"${value}"`, kind: "option", source: name }] });
    }
  }
  return lines;
}

export default function InstallConfigurator({ owner, repo }: Props) {
  const versionId = useId();
  const [platform, setPlatform] = useState<Platform>("linux");
  const [format, setFormat] = useState<Format>("terminal");
  const [action, setAction] = useState<Action>("install");
  const [domain, setDomain] = useState<Domain>(primaryDomain);
  const [version, setVersion] = useState("");
  const [pathMode, setPathMode] = useState<PathMode>("ask");
  const [requireChecksum, setRequireChecksum] = useState(false);
  const [force, setForce] = useState(false);
  const [verbose, setVerbose] = useState(false);
  const [changed, setChanged] = useState<{ source: string; serial: number }>();
  const serial = useRef(0);

  useEffect(() => setPlatform(detectPlatform()), []);

  /** Wraps a setter so the command parts it changes flash. */
  function track<T>(source: string, set: (value: T) => void) {
    return (value: T) => {
      set(value);
      serial.current += 1;
      setChanged({ source, serial: serial.current });
    };
  }

  const trimmedVersion = version.trim();
  const versionInvalid = trimmedVersion !== "" && trimmedVersion !== "latest" && !isValidVersion(trimmedVersion);
  const installing = action === "install";

  const env: ScriptEnv = [];
  if (installing) {
    // CI runs never ask and change only the current shell, so the step leaves PATH alone.
    if (format === "terminal" && pathMode !== "ask") env.push(["INSTL_MODIFY_PATH", pathMode]);
    if (requireChecksum) env.push(["INSTL_REQUIRE_CHECKSUM", "1"]);
    if (force) env.push(["INSTL_FORCE", "1"]);
  }
  const options = {
    owner,
    repo,
    platform,
    action,
    origin: `https://${domain}`,
    verbose: installing && verbose,
    ...(installing && trimmedVersion && trimmedVersion !== "latest" && !versionInvalid ? { version: trimmedVersion } : {}),
  };
  const parts = commandParts({ ...options, env: format === "terminal" ? env : [] });
  const lines = format === "actions" ? actionsLines(owner, repo, platform, parts, env) : [];
  const text =
    format === "terminal"
      ? joinParts(parts)
      : lines.map((line) => `${line.indent}${line.key}:${line.parts.length ? ` ${joinParts(line.parts)}` : ""}`).join("\n");
  const url = scriptUrl(options);
  const windows = platform === "windows";

  return (
    <div className="relative border border-border bg-bg">
      <Corners />
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
        <Segmented
          label="Platform"
          value={platform}
          options={platforms.map((p) => ({ value: p, label: platformNames[p] }))}
          onChange={track("platform", setPlatform)}
        />
        <Segmented
          label="Where the command runs"
          value={format}
          size="sm"
          options={[
            { value: "terminal", label: windows ? "PowerShell" : "Terminal" },
            { value: "actions", label: "GitHub Actions" },
          ]}
          onChange={setFormat}
        />
      </div>

      <div className="flex items-start gap-3 px-4 py-5 sm:px-5 sm:py-7">
        <pre className="min-w-0 flex-1 pt-1 font-mono text-[13px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] sm:text-[15px]" aria-live="polite">
          {format === "terminal" ? (
            <code>
              <span className="text-subtle select-none">{windows ? "> " : "$ "}</span>
              <Parts parts={parts} changed={changed} />
            </code>
          ) : (
            <code>
              {lines.map((line) => (
                <span key={line.key} className="block">
                  <span className="text-subtle">{line.indent}</span>
                  <span className="text-muted">{line.key}:</span>
                  {line.parts.length > 0 && " "}
                  <Parts parts={line.parts} changed={changed} />
                </span>
              ))}
            </code>
          )}
        </pre>
        <CopyButton text={text} label={format === "terminal" ? "Copy the command" : "Copy the step"} />
      </div>

      <div className="border-t border-border px-4 sm:px-5">
        <Field label="Command">
          <Segmented
            label="Command"
            value={action}
            size="sm"
            options={[
              { value: "install", label: "Install" },
              { value: "uninstall", label: "Uninstall" },
            ]}
            onChange={track("action", setAction)}
          />
        </Field>

        <div className="border-t border-border">
          <Field label="Domain">
            <Segmented label="Domain" value={domain} size="sm" options={domains.map((d) => ({ value: d, label: d }))} onChange={track("domain", setDomain)} />
            <p className="mt-1.5 text-[13px] text-muted">Both serve the same script. instl.sh is shorter to type.</p>
          </Field>
        </div>

        {installing ? (
          <div className="divide-y divide-border border-t border-border">
            <Field label="Release" htmlFor={versionId}>
              <input
                id={versionId}
                type="text"
                value={version}
                onChange={(event) => track("version", setVersion)(event.target.value)}
                placeholder="latest"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                aria-invalid={versionInvalid}
                aria-describedby={`${versionId}-hint`}
                className="h-9 w-full max-w-64 rounded-md border border-border bg-bg px-3 font-mono text-sm outline-none placeholder:text-subtle focus-visible:border-fg aria-invalid:border-red-600"
              />
              <p id={`${versionId}-hint`} className="mt-1.5 text-[13px] text-muted">
                {versionInvalid ? (
                  "A tag uses letters, digits and . _ + / - only."
                ) : (
                  <>
                    A tag from the{" "}
                    <a href={`https://github.com/${owner}/${repo}/releases`} className="underline decoration-border underline-offset-4 hover:text-fg hover:decoration-fg">
                      releases
                    </a>
                    , such as <code className="font-mono">v1.2.3</code>. Empty installs the latest.
                  </>
                )}
              </p>
            </Field>

            {format === "terminal" && (
              <Field label="Shell PATH">
                <Segmented
                  label="Shell PATH"
                  value={windows && pathMode === "current" ? "all" : pathMode}
                  size="sm"
                  options={
                    windows
                      ? [
                          { value: "ask", label: "Ask first" },
                          { value: "all", label: "Add" },
                          { value: "no", label: "Leave it" },
                        ]
                      : [
                          { value: "ask", label: "Ask first" },
                          { value: "all", label: "All shells", title: "Edit the config file of every shell found" },
                          { value: "current", label: "Current shell" },
                          { value: "no", label: "Leave it" },
                        ]
                  }
                  onChange={track("INSTL_MODIFY_PATH", setPathMode)}
                />
                <p className="mt-1.5 text-[13px] text-muted">
                  {pathMode === "ask"
                    ? "The script lists the files it wants to change and waits for a yes. Without a terminal it changes only the current shell."
                    : pathMode === "no"
                      ? windows
                        ? "The script leaves the user PATH unchanged."
                        : "The script prints the line to add to your shell config yourself."
                      : windows
                        ? "The script adds the directory to the user PATH without asking."
                        : "The script edits the shell config files without asking."}
                </p>
              </Field>
            )}

            <Field label="Safety">
              <div className="space-y-3 pt-1">
                <Checkbox checked={requireChecksum} onChange={track("INSTL_REQUIRE_CHECKSUM", setRequireChecksum)} hint="Stops when the release has no SHA-256 for the file.">
                  Require a checksum
                </Checkbox>
                <Checkbox checked={force} onChange={track("INSTL_FORCE", setForce)} hint="Also replaces commands of the same name from other installs.">
                  Reinstall the same version
                </Checkbox>
              </div>
            </Field>

            <Field label="Output">
              <div className="pt-1">
                <Checkbox checked={verbose} onChange={track("verbose", setVerbose)} hint="For bug reports and for reading what the script does.">
                  Print every decision
                </Checkbox>
              </div>
            </Field>
          </div>
        ) : (
          <p className="border-t border-border py-3.5 text-sm text-muted">
            Deletes the installed files and the command links. {windows ? "It also removes the PATH entry." : "The PATH line in your shell config stays."}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-border px-4 py-3 text-[13px] text-muted sm:px-5">
        <span>
          {format === "actions"
            ? "Later steps find the command on PATH."
            : windows
              ? "Run it in PowerShell. No admin rights needed."
              : "Run it in a terminal. No sudo needed."}
        </span>
        <span className="flex gap-5">
          <a href={url} target="_blank" rel="noopener" className="hover:text-fg">
            Read the script
          </a>
          <a href="/docs/configuration" className="hover:text-fg">
            All settings
          </a>
        </span>
      </div>
    </div>
  );
}
