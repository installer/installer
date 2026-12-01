import { useId, useState } from "react";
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
import { platforms, type Platform } from "../lib/instl/request";
import type { BadgeCounts } from "../lib/stats/queries";
import { Checkbox, Corners, CopyButton, Field, Segmented } from "./ui";

type Format = "markdown" | "html" | "url";

interface Props {
  owner: string;
  repo: string;
  /** Every count a badge can show. Undefined while the database is down. */
  counts: BadgeCounts | undefined;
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

export default function BadgeBuilder({ owner, repo, counts }: Props) {
  const labelId = useId();
  const [params, setParams] = useState<BadgeParams>(defaultBadgeParams);
  const [format, setFormat] = useState<Format>("markdown");

  const set = <K extends keyof BadgeParams>(key: K) => (value: BadgeParams[K]) => setParams((current) => ({ ...current, [key]: value }));

  const count = counts?.[params.platform ?? "all"][params.period];
  const value = count === undefined ? "n/a" : badgeValue(count, params.period);
  const render = (style: BadgeStyle) => renderBadge({ ...params, style, value, color: count === undefined ? "gray" : params.color });

  const page = `${primaryOrigin}/${owner}/${repo}`;
  const url = `${page}/badge.svg${badgeSearch(params)}`;
  const alt = params.label || "installs";
  const snippet =
    format === "markdown" ? `[![${alt}](${url})](${page})` : format === "html" ? `<a href="${page}"><img src="${url}" alt="${alt}"></a>` : url;
  const preview = dataUrl(render(params.style));
  const scale = params.style === "for-the-badge" ? 1.5 : 2;

  return (
    <div className="relative border border-border bg-bg">
      <Corners />
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="grid grid-rows-2 border-b border-border lg:border-r lg:border-b-0" aria-label="Preview" role="group">
          {(["light", "dark"] as const).map((theme) => (
            <div key={theme} className={`badge-stage badge-stage-${theme} relative flex min-h-36 items-center justify-center p-6`}>
              <img src={preview} alt={`${alt}: ${value}`} style={{ zoom: scale }} />
              <span className="absolute bottom-2.5 left-3 text-xs">{theme === "light" ? "Light README" : "Dark README"}</span>
            </div>
          ))}
        </div>

        <div className="divide-y divide-border px-4 sm:px-5">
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
                options={[{ value: "all" as const, label: "All platforms" }, ...platforms.map((p) => ({ value: p, label: platformNames[p] }))]}
                onChange={(p) => set("platform")(p === "all" ? undefined : (p as Platform))}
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
