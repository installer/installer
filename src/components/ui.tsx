import { useId, useState, type ReactNode } from "react";
import type { Platform } from "../lib/instl/request";

/** The visitor's platform from the user agent. Linux when unsure. */
export function detectPlatform(): Platform {
  const agent = navigator.userAgent;
  if (/Windows/i.test(agent)) return "windows";
  if (/Mac OS X|Macintosh/i.test(agent)) return "macos";
  return "linux";
}

/**
 * Crosshair marks on the four corners of a framed tool, the same frame as the
 * README banner. The parent needs `position: relative` and a border.
 */
export function Corners() {
  return (
    <>
      <span className="crosshair -top-[6px] -left-[6px]" aria-hidden="true" />
      <span className="crosshair -top-[6px] -right-[6px]" aria-hidden="true" />
      <span className="crosshair -bottom-[6px] -left-[6px]" aria-hidden="true" />
      <span className="crosshair -right-[6px] -bottom-[6px]" aria-hidden="true" />
    </>
  );
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: readonly { value: T; label: ReactNode; title?: string }[];
  onChange: (value: T) => void;
  size?: "sm" | "md";
}

/** A single choice out of a few, as a row of buttons. */
export function Segmented<T extends string>({ label, value, options, onChange, size = "md" }: SegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full flex-wrap rounded-lg border border-border bg-bg p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          title={option.title}
          onClick={() => onChange(option.value)}
          className={`rounded-md text-muted transition-colors hover:text-fg aria-checked:bg-surface aria-checked:text-fg aria-checked:shadow-[inset_0_0_0_1px_var(--border)] ${
            size === "sm" ? "px-2.5 py-1 text-[13px]" : "px-3 py-1.5 text-sm"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  hint?: ReactNode;
}

export function Checkbox({ checked, onChange, children, hint }: CheckboxProps) {
  const id = useId();
  return (
    <div className="flex gap-3">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="mt-0.5 size-4 shrink-0 accent-(--accent)"
      />
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm">
          {children}
        </label>
        {hint && (
          <p id={`${id}-hint`} className="mt-0.5 text-[13px] text-muted">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}

/** One labeled row of a tool's settings. The label column collapses on phones. */
export function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  const Label = htmlFor ? "label" : "p";
  return (
    <div className="grid gap-2 py-3.5 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-6">
      <Label htmlFor={htmlFor} className="pt-1.5 text-sm text-muted">
        {label}
      </Label>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Copies text and reports `copied` as true for a moment after. */
export function useCopy(): [copied: boolean, copy: (text: string) => Promise<void>] {
  const [copied, setCopied] = useState(false);
  async function copy(text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }
  return [copied, copy];
}

/** The copy icon, or a check mark once the copy went through. */
export function CopyIcon({ copied, className }: { copied: boolean; className: string }) {
  return copied ? (
    <svg className={`${className} text-accent`} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M3 8.5l3 3 7-7" />
    </svg>
  ) : (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
      <path d="M10.5 3.5v-.5a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" />
    </svg>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, copy] = useCopy();
  return (
    <button
      type="button"
      onClick={() => copy(text)}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border bg-bg px-2.5 text-[13px] text-muted transition-colors hover:border-fg/30 hover:text-fg"
      aria-label={copied ? "Copied" : label}
    >
      <CopyIcon copied={copied} className="size-3.5" />
      <span aria-hidden="true">{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}
