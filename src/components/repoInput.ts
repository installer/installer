import { useSyncExternalStore } from "react";

// Astro hydrates each island as its own React root, but they all import this
// module once per page, so the state below is shared across islands.
let value = "";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setRepoInput(next: string) {
  value = next;
  for (const listener of listeners) listener();
}

/** The repository the visitor typed, shared by every island on the page that asks for it. */
export function useRepoInput(): [input: string, setInput: (next: string) => void] {
  return [useSyncExternalStore(subscribe, () => value, () => ""), setRepoInput];
}
