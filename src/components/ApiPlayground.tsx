import { useEffect, useRef, useState, type FormEvent } from "react";
import { primaryOrigin } from "../lib/instl/hosts";
import { Corners, CopyIcon, useCopy } from "./ui";

interface QueryParam {
  name: string;
  /** Shown in the empty field. */
  placeholder: string;
}

interface Props {
  /** The endpoint path with its parameters in braces, such as /api/stats/{owner}/{repo}. */
  path: string;
  /** Values the path parameters start with, so the first request returns real data. */
  defaults?: Record<string, string>;
  /** Optional query parameters, sent only when filled in. */
  query?: QueryParam[];
}

type Result =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "response"; status: number; ms: number; body: string }
  | { kind: "failed"; ms: number };

const statusTexts: Record<number, string> = { 200: "OK", 400: "Bad Request", 404: "Not Found", 503: "Service Unavailable" };

const segmentPattern = /(\{\w+\})/;

/** Colors the keys, strings, numbers and literals of pretty printed JSON. */
function JsonText({ text }: { text: string }) {
  const tokens = text.split(/("(?:\\.|[^"\\])*"(?=\s*:)|"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?|\btrue\b|\bfalse\b|\bnull\b)/);
  return (
    <>
      {tokens.map((token, i) => {
        if (i % 2 === 0) return <span key={i} className="text-term-muted">{token}</span>;
        const isKey = token.startsWith('"') && /^\s*:/.test(tokens[i + 1] ?? "");
        const className = isKey ? "text-term-fg" : token.startsWith('"') ? "text-term-accent" : "json-literal";
        return (
          <span key={i} className={className}>
            {token}
          </span>
        );
      })}
    </>
  );
}

/**
 * A request line with the path parameters as fields, and the live response
 * below it. It asks the same origin, so it also works in development.
 */
export default function ApiPlayground({ path, defaults = {}, query = [] }: Props) {
  const segments = path.split(segmentPattern);
  const names = segments.filter((s) => segmentPattern.test(s)).map((s) => s.slice(1, -1));
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries([...names, ...query.map((q) => q.name)].map((name) => [name, defaults[name] ?? ""])));
  const [result, setResult] = useState<Result>({ kind: "idle" });
  const [copied, copy] = useCopy();
  const controller = useRef<AbortController | undefined>(undefined);

  const filledPath = segments.map((s) => (segmentPattern.test(s) ? encodeURIComponent(values[s.slice(1, -1)]?.trim() ?? "") : s)).join("");
  const search = new URLSearchParams(
    query.flatMap((q) => {
      const value = values[q.name]?.trim();
      return value ? [[q.name, value]] : [];
    }),
  ).toString();
  const requestPath = `${filledPath}${search ? `?${search}` : ""}`;
  const missing = names.filter((name) => !values[name]?.trim());

  async function send() {
    if (missing.length > 0) return;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setResult({ kind: "loading" });
    const start = performance.now();
    try {
      const response = await fetch(requestPath, { signal: abort.signal, headers: { Accept: "application/json" } });
      const text = await response.text();
      let body = text;
      try {
        body = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // Not JSON: show the body as it came.
      }
      setResult({ kind: "response", status: response.status, ms: Math.round(performance.now() - start), body });
    } catch (error) {
      if (abort.signal.aborted) return;
      console.error(error);
      setResult({ kind: "failed", ms: Math.round(performance.now() - start) });
    }
  }

  // The first request runs on its own, so the reader sees real data before typing anything.
  useEffect(() => {
    void send();
    return () => controller.current?.abort();
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    void send();
  }

  const set = (name: string) => (value: string) => setValues((current) => ({ ...current, [name]: value }));
  const ok = result.kind === "response" && result.status < 400;

  return (
    <div className="relative border border-border bg-bg">
      <Corners />
      <form onSubmit={submit} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:p-4">
        <div className="flex min-w-0 flex-1 items-baseline gap-3">
          <span className="shrink-0 rounded bg-accent/12 px-1.5 py-0.5 font-mono text-xs font-semibold text-accent">GET</span>
          <p className="min-w-0 font-mono text-[13px] leading-8 [overflow-wrap:anywhere] sm:text-sm">
            <span className="text-subtle">{primaryOrigin}</span>
            {segments.map((segment, i) => {
              if (!segmentPattern.test(segment)) return <span key={i}>{segment}</span>;
              const name = segment.slice(1, -1);
              return <PathField key={i} name={name} value={values[name] ?? ""} onChange={set(name)} />;
            })}
            {query.map((q, i) => (
              <span key={q.name} className={values[q.name]?.trim() ? "" : "opacity-60 focus-within:opacity-100"}>
                <span className="text-muted">{i === 0 ? "?" : "&"}{q.name}=</span>
                <PathField name={q.name} value={values[q.name] ?? ""} placeholder={q.placeholder} onChange={set(q.name)} optional />
              </span>
            ))}
          </p>
        </div>
        <button
          type="submit"
          disabled={missing.length > 0}
          className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg bg-fg px-4 text-sm font-medium text-bg transition-opacity hover:opacity-85 disabled:opacity-40"
        >
          Send request
        </button>
      </form>

      <div className="border-t border-border bg-term-bg text-term-fg">
        <div className="flex min-h-11 items-center justify-between gap-3 border-b border-white/10 px-3 sm:px-4">
          <p aria-live="polite" className="flex items-center gap-2.5 font-mono text-xs">
            {result.kind === "loading" && <span className="text-term-muted">Waiting for the response</span>}
            {result.kind === "idle" && <span className="text-term-muted">{missing.length > 0 ? `Fill in ${missing.join(" and ")} to send the request.` : "Press Send request."}</span>}
            {result.kind === "failed" && <span className="text-red-400">The request did not reach the server. Check your connection and send it again.</span>}
            {result.kind === "response" && (
              <>
                <span className={`size-2 rounded-full ${ok ? "bg-term-accent" : "bg-red-400"}`} aria-hidden="true" />
                <span className={ok ? "text-term-fg" : "text-red-400"}>
                  {result.status} {statusTexts[result.status] ?? ""}
                </span>
                <span className="text-term-muted">{result.ms} ms</span>
              </>
            )}
          </p>
          <button
            type="button"
            onClick={() => copy(`curl ${primaryOrigin}${requestPath}`)}
            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs text-term-muted transition-colors hover:text-term-fg"
            aria-label={copied ? "Copied" : "Copy as curl command"}
          >
            <CopyIcon copied={copied} className="size-3.5" />
            <span aria-hidden="true">{copied ? "Copied" : "curl"}</span>
          </button>
        </div>
        <pre
          className={`max-h-96 min-h-24 overflow-auto p-3 font-mono text-xs leading-5 sm:p-4 sm:text-[13px] ${result.kind === "loading" ? "opacity-50" : ""}`}
          aria-label="Response body"
          tabIndex={0}
        >
          {result.kind === "response" ? <JsonText text={result.body} /> : " "}
        </pre>
      </div>
    </div>
  );
}

interface PathFieldProps {
  name: string;
  value: string;
  placeholder?: string;
  optional?: boolean;
  onChange: (value: string) => void;
}

/** A path or query parameter as a field inside the URL, as wide as its text. */
function PathField({ name, value, placeholder = name, optional = false, onChange }: PathFieldProps) {
  return (
    <input
      type="text"
      value={value}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      aria-label={optional ? `${name} (optional)` : name}
      autoComplete="off"
      spellCheck={false}
      style={{ width: `${Math.max(value.length, placeholder.length, 2)}ch` }}
      className="path-field"
    />
  );
}
