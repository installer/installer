import { useEffect, useId, useState } from "react";
import {
  badgeSearch,
  badgeStyles,
  badgeValue,
  defaultBadgeParams,
  maxLabelLength,
  namedColors,
  renderBadge,
  resolveColor,
  type BadgeParams,
  type BadgeStyle,
  type NamedColor,
} from "../lib/badge/badge";
import { platformNames } from "../lib/instl/commands";
import { primaryOrigin } from "../lib/instl/hosts";
import { commandPlatforms, type CommandPlatform } from "../lib/instl/request";
import type { BadgeCounts } from "../lib/stats/queries";
import { parseRepoInput } from "./CommandBuilder";
import { Checkbox, Corners, CopyButton, Field, Segmented } from "./ui";

type Format = "markdown" | "html" | "url";

interface Repository {
  owner: string;
  repo: string;
  /** Every count a badge can show. Undefined while the database is down. */
  counts: BadgeCounts | undefined;
}

interface Props {
  /**
   * The repository the badge is for, as on its own page. Without it the
   * builder asks for one and previews the badge the server renders, since a
   * static page has no counts to draw it with.
   */
  repository?: Repository;
}

const styleNames: Record<BadgeStyle, string> = { flat: "Flat", "flat-square": "Square", "for-the-badge": "Large" };
const valueColors: NamedColor[] = ["green", "blue", "violet", "orange", "red", "gray", "black"];
const labelColors: NamedColor[] = ["slate", "black", "gray", "white"];

function dataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

interface SwatchesProps {
  label: string;
  value: string;
  names: NamedColor[];
  onChange: (value: string) => void;
}

/** Named colors as swatches, plus a native picker for any other color. */
function Swatches({ label, value, names, onChange }: SwatchesProps) {
  const custom = !(names as string[]).includes(value);
  const hex = resolveColor(value) ?? namedColors.green;
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-2">
      {names.map((name) => (
        <button
          key={name}
          type="button"
          role="radio"
          aria-checked={value === name}
          aria-label={name}
          title={name}
          onClick={() => onChange(name)}
          className="swatch"
          style={{ background: namedColors[name] }}
        />
      ))}
      <label className={`swatch swatch-custom ${custom ? "is-checked" : ""}`} title="Another color" style={custom ? { background: hex } : undefined}>
        <span className="sr-only">Another color</span>
        <input type="color" value={hex} onChange={(event) => onChange(event.target.value.slice(1))} className="sr-only" />
      </label>
      {custom && <span className="font-mono text-[13px] text-muted">{hex}</span>}
    </div>
  );
}

/** Follows value once it has stopped changing for delay milliseconds. */
function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

const exampleRepo = { owner: "YOUR", repo: "REPO" };

export default function BadgeBuilder({ repository }: Props) {
  const labelId = useId();
  const repoId = useId();
  const [params, setParams] = useState<BadgeParams>(defaultBadgeParams);
  const [format, setFormat] = useState<Format>("markdown");
  const [repoInput, setRepoInput] = useState("");

  const set = <K extends keyof BadgeParams>(key: K) => (value: BadgeParams[K]) => setParams((current) => ({ ...current, [key]: value }));

  const parsed = parseRepoInput(repoInput);
  const invalid = repoInput.trim() !== "" && !parsed;
  const { owner, repo } = repository ?? parsed ?? exampleRepo;

  // Without a repository the style thumbnails show a made up count.
  const count = repository ? repository.counts?.[params.platform ?? "all"][params.period] : 1234;
  const value = count === undefined ? "n/a" : badgeValue(count, params.period);
  const render = (style: BadgeStyle) => renderBadge({ ...params, style, value, color: count === undefined ? "gray" : params.color });

  const page = `${primaryOrigin}/${owner}/${repo}`;
  const url = `${page}/badge.svg${badgeSearch(params)}`;
  const alt = params.label || "installs";
  const snippet =
    format === "markdown" ? `[![${alt}](${url})](${page})` : format === "html" ? `<a href="${page}"><img src="${url}" alt="${alt}"></a>` : url;
  // The server's badge for the entered repository, from the same origin so it
  // works in development too. Debounced so typing doesn't fetch every prefix.
  const served = useDebounced(parsed ? `/${parsed.owner}/${parsed.repo}/badge.svg${badgeSearch(params)}` : undefined, 300);
  const preview = repository || !served ? dataUrl(render(params.style)) : served;
  const scale = params.style === "for-the-badge" ? 1.5 : 2;

  return (
    <div className="@container relative border border-border bg-bg">
      <Corners />
      <div className="grid @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="grid grid-rows-2 border-b border-border @3xl:border-r @3xl:border-b-0" aria-label="Preview" role="group">
          {(["light", "dark"] as const).map((theme) => (
            <div key={theme} className={`badge-stage badge-stage-${theme} relative flex min-h-36 items-center justify-center p-6`}>
              <img src={preview} alt={`${alt}: ${value}`} style={{ zoom: scale }} />
              <span className="absolute bottom-2.5 left-3 text-xs">{theme === "light" ? "Light README" : "Dark README"}</span>
            </div>
          ))}
        </div>

        <div className="divide-y divide-border px-4 sm:px-5">
          {!repository && (
            <Field label="Repository" htmlFor={repoId}>
              <input
                id={repoId}
                type="text"
                value={repoInput}
                onChange={(event) => setRepoInput(event.target.value)}
                placeholder="your/repo"
                aria-invalid={invalid}
                autoComplete="off"
                spellCheck={false}
                className="h-9 w-full max-w-64 rounded-md border border-border bg-bg px-3 font-mono text-sm outline-none focus-visible:border-fg aria-invalid:border-red-600"
              />
              <p aria-live="polite" className={`mt-1.5 text-[13px] ${invalid ? "text-red-600" : "text-muted"}`}>
                {invalid ? "GitHub would not accept that name." : "Paste your/repo or a GitHub URL. The preview shows its real count."}
              </p>
            </Field>
          )}
          <Field label="Style">
            <div role="radiogroup" aria-label="Style" className="flex flex-wrap gap-2">
              {badgeStyles.map((style) => (
                <button
                  key={style}
                  type="button"
                  role="radio"
                  aria-checked={params.style === style}
                  onClick={() => set("style")(style)}
                  className="style-option flex flex-col items-start gap-1.5 rounded-md border border-border px-2.5 py-2 text-[13px] text-muted hover:text-fg aria-checked:border-fg aria-checked:text-fg"
                >
                  <img src={dataUrl(render(style))} alt="" className="h-4 w-auto max-w-32 object-contain object-left" />
                  {styleNames[style]}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Count">
            <div className="flex flex-col items-start gap-2">
              <Segmented
                label="Platforms"
                size="sm"
                value={params.platform ?? "all"}
                options={[{ value: "all" as const, label: "All platforms" }, ...commandPlatforms.map((p) => ({ value: p, label: platformNames[p] }))]}
                onChange={(p) => set("platform")(p === "all" ? undefined : (p as CommandPlatform))}
              />
              <Segmented
                label="Period"
                size="sm"
                value={params.period}
                options={[
                  { value: "all", label: "All time" },
                  { value: "month", label: "Last 30 days" },
                  { value: "week", label: "Last 7 days" },
                ]}
                onChange={set("period")}
              />
            </div>
          </Field>
          <Field label="Label" htmlFor={labelId}>
            <input
              id={labelId}
              type="text"
              value={params.label}
              maxLength={maxLabelLength}
              onChange={(event) => set("label")(event.target.value)}
              autoComplete="off"
              className="h-9 w-full max-w-64 rounded-md border border-border bg-bg px-3 text-sm outline-none focus-visible:border-fg"
            />
            <p className="mt-1.5 text-[13px] text-muted">Leave it empty to show the count alone.</p>
          </Field>
          <Field label="Count color">
            <Swatches label="Count color" value={params.color} names={valueColors} onChange={set("color")} />
          </Field>
          <Field label="Label color">
            <Swatches label="Label color" value={params.labelColor} names={labelColors} onChange={set("labelColor")} />
          </Field>
          <Field label="Logo">
            <div className="pt-1">
              <Checkbox checked={params.logo} onChange={set("logo")}>
                Show the installer mark
              </Checkbox>
            </div>
          </Field>
        </div>
      </div>

      <div className="border-t border-border">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-3 sm:px-5">
          <Segmented
            label="Format"
            size="sm"
            value={format}
            options={[
              { value: "markdown", label: "Markdown" },
              { value: "html", label: "HTML" },
              { value: "url", label: "Image URL" },
            ]}
            onChange={setFormat}
          />
          <div className="flex items-center gap-2">
            {badgeSearch(params) !== "" && (
              <button type="button" onClick={() => setParams(defaultBadgeParams)} className="h-8 px-2 text-[13px] text-muted hover:text-fg">
                Reset
              </button>
            )}
            <CopyButton text={snippet} label="Copy the badge code" />
          </div>
        </div>
        <pre className="px-4 pt-3 pb-4 font-mono text-[13px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] sm:px-5">{snippet}</pre>
      </div>
    </div>
  );
}
