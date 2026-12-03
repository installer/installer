import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { commandParts, joinParts, platformNames, type CommandPart, type ScriptEnv } from "../lib/instl/commands";
import { domains, primaryDomain, type Domain } from "../lib/instl/hosts";
import { commandPlatforms, isValidMatch, isValidVersion, type Action, type CommandPlatform } from "../lib/instl/request";
import { scriptUrl } from "../lib/instl/urls";
import { parseRepoInput } from "./CommandBuilder";
import { Checkbox, Corners, CopyButton, detectPlatform, Field, Segmented } from "./ui";

type Format = "terminal" | "actions";
type PathMode = "ask" | "all" | "current" | "no";
type Colors = "auto" | "always" | "never";

interface Props {
  /**
   * The repository the command is for, as on its own page. Without it the
   * configurator asks for one and offers every setting the script reads,
   * for the configuration docs.
   */
  repository?: { owner: string; repo: string };
}

const partColors: Record<CommandPart["kind"], string> = {
  shell: "text-muted",
  origin: "",
  repo: "font-semibold text-accent",
  platform: "text-blue",
  option: "text-violet",
};

const inputClass =
  "h-9 w-full max-w-64 rounded-md border border-border bg-bg px-3 font-mono text-sm outline-none placeholder:text-subtle focus-visible:border-fg aria-invalid:border-red-600";
const linkClass = "underline decoration-border underline-offset-4 hover:text-fg hover:decoration-fg";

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

/** A value in single quotes, the YAML style that leaves backslashes in Windows paths alone. */
function yamlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/** A GitHub Actions step as lines. The run line is the command without its variables. */
function actionsLines(name: string, platform: CommandPlatform, run: CommandPart[], env: ScriptEnv) {
  const lines: { indent: string; key: string; parts: CommandPart[] }[] = [{ indent: "- ", key: "name", parts: [{ text: `Install ${name}`, kind: "origin" }] }];
  if (platform === "windows") lines.push({ indent: "  ", key: "shell", parts: [{ text: "pwsh", kind: "origin" }] });
  lines.push({ indent: "  ", key: "run", parts: run });
  if (env.length > 0) {
    lines.push({ indent: "  ", key: "env", parts: [] });
    for (const [key, value] of env) {
      lines.push({ indent: "    ", key, parts: [{ text: yamlString(value), kind: "option", source: key }] });
    }
  }
  return lines;
}

/** Width of the indent and key of a line, in characters. */
function hang(line: { indent: string; key: string }): number {
  return line.indent.length + line.key.length + 2;
}

/**
 * Whether the scripts accept path as an absolute directory on platform. They
 * expand a leading %VAR% on Windows and a leading ~ on Linux and macOS.
 */
function isAbsolutePath(path: string, platform: CommandPlatform): boolean {
  if (/[\r\n]/.test(path)) return false;
  return platform === "windows" ? /^([A-Za-z]:[\\/]|\\\\|%[^%]+%([\\/]|$))/.test(path) : /^(\/|~(\/|$))/.test(path);
}

interface PathFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  invalid: boolean;
  hint: ReactNode;
}

function PathField({ label, value, onChange, placeholder, invalid, hint }: PathFieldProps) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <input
        id={id}
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        aria-invalid={invalid}
        aria-describedby={`${id}-hint`}
        className={`${inputClass} max-w-80`}
      />
      <p id={`${id}-hint`} className={`mt-1.5 text-[13px] ${invalid ? "text-red-600" : "text-muted"}`}>
        {hint}
      </p>
    </Field>
  );
}

export default function InstallConfigurator({ repository }: Props) {
  const repoId = useId();
  const versionId = useId();
  const matchId = useId();
  const allSettings = !repository;
  const [repoInput, setRepoInput] = useState("");
  const [platform, setPlatform] = useState<CommandPlatform>("unix");
  const [format, setFormat] = useState<Format>("terminal");
  const [action, setAction] = useState<Action>("install");
  const [domain, setDomain] = useState<Domain>(primaryDomain);
  const [version, setVersion] = useState("");
  const [match, setMatch] = useState("");
  const [pathMode, setPathMode] = useState<PathMode>("ask");
  const [home, setHome] = useState("");
  const [binDir, setBinDir] = useState("");
  const [requireChecksum, setRequireChecksum] = useState(false);
  const [force, setForce] = useState(false);
  const [verbose, setVerbose] = useState(false);
  const [colors, setColors] = useState<Colors>("auto");
  const [token, setToken] = useState(true);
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

  const parsed = repository ?? parseRepoInput(repoInput);
  const repoInvalid = repoInput.trim() !== "" && !parsed;
  const { owner, repo } = parsed ?? { owner: "YOUR", repo: "REPO" };

  const trimmedVersion = version.trim();
  const versionInvalid = trimmedVersion !== "" && trimmedVersion !== "latest" && !isValidVersion(trimmedVersion);
  const trimmedMatch = match.trim();
  const matchInvalid = trimmedMatch !== "" && !isValidMatch(trimmedMatch);
  const installing = action === "install";
  const windows = platform === "windows";
  const actions = format === "actions";

  const trimmedHome = home.trim();
  const trimmedBinDir = binDir.trim();
  const homeInvalid = trimmedHome !== "" && !isAbsolutePath(trimmedHome, platform);
  const binDirInvalid = trimmedBinDir !== "" && !isAbsolutePath(trimmedBinDir, platform);

  const env: ScriptEnv = [];
  // CI runs never ask and change only the current shell, so the step leaves PATH alone.
  if (installing && !actions && pathMode !== "ask") env.push(["INSTL_MODIFY_PATH", pathMode]);
  if (allSettings) {
    if (trimmedHome && !homeInvalid) env.push(["INSTL_HOME", trimmedHome]);
    if (!windows && trimmedBinDir && !binDirInvalid) env.push(["INSTL_BIN_DIR", trimmedBinDir]);
  }
  if (installing && requireChecksum) env.push(["INSTL_REQUIRE_CHECKSUM", "1"]);
  if (installing && force) env.push(["INSTL_FORCE", "1"]);
  if (allSettings && colors === "always") env.push(["FORCE_COLOR", "1"]);
  if (allSettings && colors === "never") env.push(["NO_COLOR", "1"]);
  if (allSettings && actions && token) env.push(["GITHUB_TOKEN", "${{ github.token }}"]);

  const options = {
    owner,
    repo,
    platform,
    action,
    origin: `https://${domain}`,
    verbose: installing && verbose,
    ...(installing && trimmedVersion && trimmedVersion !== "latest" && !versionInvalid ? { version: trimmedVersion } : {}),
    ...(installing && trimmedMatch && !matchInvalid ? { match: trimmedMatch } : {}),
  };
  const parts = commandParts({ ...options, env: actions ? [] : env });
  const lines = actions ? actionsLines(`${owner}/${repo}`, platform, parts, env) : [];
  const text = actions
    ? lines.map((line) => `${line.indent}${line.key}:${line.parts.length ? ` ${joinParts(line.parts)}` : ""}`).join("\n")
    : joinParts(parts);
  const url = scriptUrl(options);

  return (
    <div className="@container relative border border-border bg-bg">
      <Corners />
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
        <Segmented
          label="Platform"
          value={platform}
          options={commandPlatforms.map((p) => ({ value: p, label: platformNames[p] }))}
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
        <pre className="min-w-0 flex-1 pt-1 font-mono text-[13px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] @2xl:text-[15px]" aria-live="polite">
          {actions ? (
            <code>
              {lines.map((line) => (
                // A wrapped value lines up under its first line, not under the key.
                <span key={line.key} className="block" style={{ paddingLeft: `${hang(line)}ch`, textIndent: `-${hang(line)}ch` }}>
                  <span className="text-subtle">{line.indent}</span>
                  <span className="text-muted">{line.key}:</span>
                  {line.parts.length > 0 && " "}
                  <Parts parts={line.parts} changed={changed} />
                </span>
              ))}
            </code>
          ) : (
            <code>
              <span className="text-subtle select-none">{windows ? "> " : "$ "}</span>
              <Parts parts={parts} changed={changed} />
            </code>
          )}
        </pre>
        <CopyButton text={text} label={actions ? "Copy the step" : "Copy the command"} />
      </div>

      <div className="divide-y divide-border border-t border-border px-4 sm:px-5">
        {allSettings && (
          <Field label="Repository" htmlFor={repoId}>
            <input
              id={repoId}
              type="text"
              value={repoInput}
              onChange={(event) => track("repo", setRepoInput)(event.target.value)}
              placeholder="your/repo"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-invalid={repoInvalid}
              aria-describedby={`${repoId}-hint`}
              className={inputClass}
            />
            <p id={`${repoId}-hint`} aria-live="polite" className={`mt-1.5 text-[13px] ${repoInvalid ? "text-red-600" : "text-muted"}`}>
              {repoInvalid ? "GitHub would not accept that name." : "Paste your/repo or a GitHub URL."}
            </p>
          </Field>
        )}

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
          {!installing && (
            <p className="mt-1.5 text-[13px] text-muted">
              Deletes the installed files and the command links. {windows ? "It also removes the PATH entry." : "The PATH line in your shell config stays."}
            </p>
          )}
        </Field>

        <Field label="Domain">
          <Segmented label="Domain" value={domain} size="sm" options={domains.map((d) => ({ value: d, label: d }))} onChange={track("domain", setDomain)} />
          <p className="mt-1.5 text-[13px] text-muted">Both serve the same script. instl.sh is shorter to type.</p>
        </Field>

        {installing && (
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
              className={inputClass}
            />
            <p id={`${versionId}-hint`} className="mt-1.5 text-[13px] text-muted">
              {versionInvalid ? (
                "A tag uses letters, digits and . _ + / - only."
              ) : parsed ? (
                <>
                  A tag from the{" "}
                  <a href={`https://github.com/${owner}/${repo}/releases`} className={linkClass}>
                    releases
                  </a>
                  , such as <code className="font-mono">v1.2.3</code>. Empty installs the latest.
                </>
              ) : (
                <>
                  A release tag, such as <code className="font-mono">v1.2.3</code>. Empty installs the latest.
                </>
              )}
            </p>
          </Field>
        )}

        {installing && (
          <Field label="File" htmlFor={matchId}>
            <input
              id={matchId}
              type="text"
              value={match}
              onChange={(event) => track("match", setMatch)(event.target.value)}
              placeholder="auto"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-invalid={matchInvalid}
              aria-describedby={`${matchId}-hint`}
              className={inputClass}
            />
            <p id={`${matchId}-hint`} className="mt-1.5 text-[13px] text-muted">
              {matchInvalid ? (
                "A term uses letters, digits and . _ + - only. Separate terms with commas."
              ) : (
                <>
                  Words the file name must contain, such as <code className="font-mono">musl</code>, for releases with several builds per machine. Empty picks
                  the build that fits.
                </>
              )}
            </p>
          </Field>
        )}

        {installing && !actions && (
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

        {allSettings && (
          <PathField
            label="Install folder"
            value={home}
            onChange={track("INSTL_HOME", setHome)}
            placeholder={windows ? "%LOCALAPPDATA%\\Programs\\instl" : "~/.local/share/instl"}
            invalid={homeInvalid}
            hint={
              homeInvalid ? (
                windows ? (
                  "Needs an absolute path, such as D:\\tools."
                ) : (
                  "Needs an absolute path, such as /opt/tools."
                )
              ) : (
                <>
                  Where the files of every install go. Uninstall and update need the same folder. See{" "}
                  <a href="/docs/install-locations" className={linkClass}>
                    Install locations
                  </a>
                  .
                </>
              )
            }
          />
        )}

        {allSettings && !windows && (
          <PathField
            label="Command folder"
            value={binDir}
            onChange={track("INSTL_BIN_DIR", setBinDir)}
            placeholder="~/.local/bin"
            invalid={binDirInvalid}
            hint={binDirInvalid ? "Needs an absolute path, such as /opt/bin." : "Where the script links the commands. Pick a folder that is on your PATH."}
          />
        )}

        {installing && (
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
        )}

        {installing && (
          <Field label="Output">
            <div className="pt-1">
              <Checkbox checked={verbose} onChange={track("verbose", setVerbose)} hint="For bug reports and for reading what the script does.">
                Print every decision
              </Checkbox>
            </div>
          </Field>
        )}

        {allSettings && (
          <Field label="Colors">
            <Segmented
              label="Colors"
              value={colors}
              size="sm"
              options={[
                { value: "auto", label: "Auto" },
                { value: "always", label: "Always" },
                { value: "never", label: "Never" },
              ]}
              onChange={(value) => {
                setColors(value);
                serial.current += 1;
                setChanged({ source: value === "never" ? "NO_COLOR" : "FORCE_COLOR", serial: serial.current });
              }}
            />
            <p className="mt-1.5 text-[13px] text-muted">
              {colors === "auto"
                ? "Colors in a terminal, plain text in files and logs."
                : colors === "always"
                  ? "Keeps the colors in logs that show them, such as GitHub Actions."
                  : "Plain text everywhere."}
            </p>
          </Field>
        )}

        {allSettings && actions && installing && (
          <Field label="GitHub API">
            <div className="pt-1">
              <Checkbox
                checked={token}
                onChange={track("GITHUB_TOKEN", setToken)}
                hint="Raises the API limit from 60 to 5,000 requests an hour. Hosted runners share addresses and reach the low limit often."
              >
                Use the workflow token
              </Checkbox>
            </div>
          </Field>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-border px-4 py-3 text-[13px] text-muted sm:px-5">
        <span>
          {actions ? "Later steps find the command on PATH." : windows ? "Run it in PowerShell. No admin rights needed." : "Run it in a terminal. No sudo needed."}
        </span>
        {(parsed || !allSettings) && (
          <span className="flex gap-5">
            {parsed && (
              <a href={url} target="_blank" rel="noopener" className="no-underline hover:text-fg">
                Read the script
              </a>
            )}
            {!allSettings && (
              <a href="/docs/configuration" className="no-underline hover:text-fg">
                All settings
              </a>
            )}
          </span>
        )}
      </div>
    </div>
  );
}
