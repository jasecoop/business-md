import { useEffect, useSyncExternalStore } from "react";
import {
  changeDraft,
  type MemoryScope,
  type MemoryState,
  type MemoryDraft,
} from "./memory-model";

type Session = {
  state: MemoryState;
  dirty: Set<string>;
  queue: Promise<unknown>;
  timer?: ReturnType<typeof setTimeout>;
  busy: number;
  loaded: boolean;
};
const sessions = new Map<string, Session>();
const listeners = new Set<() => void>();
window.addEventListener("beforeunload", (event) => {
  if ([...sessions.values()].some((s) => s.dirty.size || s.busy)) {
    event.preventDefault();
    event.returnValue = "";
  }
});
const key = (company: string, scope: MemoryScope) => `${company}:${scope}`;
const url = (company: string, scope: MemoryScope, path = "") =>
  `/api/memory${path}?company=${encodeURIComponent(company)}&scope=${scope}`;
function session(company: string, scope: MemoryScope) {
  const k = key(company, scope);
  if (!sessions.has(k))
    sessions.set(k, {
      state: {
        documents: [],
        drafts: {},
        proposals: [],
        connections: {},
        loading: true,
      },
      dirty: new Set(),
      queue: Promise.resolve(),
      busy: 0,
      loaded: false,
    });
  return sessions.get(k)!;
}
const emit = () => listeners.forEach((fn) => fn());
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
async function request(
  company: string,
  scope: MemoryScope,
  operation?: string,
  input?: Record<string, unknown>,
) {
  const response = await fetch(
    url(company, scope),
    operation
      ? {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Control-Station-Memory": "1",
          },
          body: JSON.stringify({ operation, input }),
        }
      : undefined,
  );
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw Error(
      "Memory needs the local Control Station server. Start npm run dev and retry.",
    );
  const result = await response.json();
  if (!response.ok)
    throw Error(
      result.error ?? "Memory could not be saved. Your draft is retained.",
    );
  return result;
}
function apply(s: Session, remote: MemoryState) {
  const drafts = { ...remote.drafts };
  for (const id of s.dirty)
    if (s.state.drafts[id])
      drafts[id] = {
        ...s.state.drafts[id],
        draftRevision: remote.drafts[id]?.draftRevision,
      };
  s.state = {
    ...remote,
    drafts,
    loading: false,
    saving: s.dirty.size > 0,
    error: undefined,
  };
  s.loaded = true;
  emit();
}
function enqueue<T>(s: Session, fn: () => Promise<T>): Promise<T> {
  s.busy++;
  const next = s.queue
    .catch(() => {})
    .then(fn)
    .catch((error) => {
      s.state = {
        ...s.state,
        error:
          error instanceof Error ? error.message : "Memory request failed.",
        loading: false,
        saving: false,
      };
      emit();
      throw error;
    })
    .finally(() => {
      s.busy--;
    });
  s.queue = next.catch(() => {});
  return next;
}
async function flushNow(company: string, scope: MemoryScope, s: Session) {
  while (s.dirty.size) {
    const id = [...s.dirty][0],
      draft = s.state.drafts[id];
    const result = await request(company, scope, "draft", { id, ...draft });
    // Preserve text typed while this request was in flight.
    if (s.state.drafts[id] === draft) s.dirty.delete(id);
    apply(s, result.state);
  }
}
export function editMemoryDraft(
  company: string,
  scope: MemoryScope,
  id: string,
  change: Partial<Pick<MemoryDraft, "title" | "body">>,
) {
  const s = session(company, scope);
  s.state = changeDraft(s.state, scope, id, change);
  s.state = { ...s.state, saving: true };
  s.dirty.add(id);
  emit();
  clearTimeout(s.timer);
  s.timer = setTimeout(() => {
    void enqueue(s, () => flushNow(company, scope, s)).catch(() => {});
  }, 450);
}
export async function refreshMemory(
  company: string,
  scope: MemoryScope = "company",
) {
  const s = session(company, scope);
  if (s.busy) return;
  if (s.dirty.size) {
    await enqueue(s, () => flushNow(company, scope, s));
    return;
  }
  await enqueue(s, async () => apply(s, await request(company, scope)));
}
export async function reloadSavedMemory(company: string, scope: MemoryScope) {
  const s = session(company, scope);
  clearTimeout(s.timer);
  await enqueue(s, async () => {
    const remote = await request(company, scope);
    s.dirty.clear();
    apply(s, remote);
  });
}
export async function commitMemory(
  company: string,
  scope: MemoryScope,
  operation: string,
  input: Record<string, unknown> = {},
) {
  const s = session(company, scope);
  clearTimeout(s.timer);
  return enqueue(s, async () => {
    await flushNow(company, scope, s);
    const id = typeof input.id === "string" ? input.id : undefined;
    const current = id ? s.state.drafts[id] : undefined;
    const result = await request(company, scope, operation, {
      ...input,
      ...(["save", "discard"].includes(operation)
        ? { draftRevision: current?.draftRevision }
        : {}),
    });
    apply(s, result.state);
    if (operation === "share")
      void refreshMemory(company, "company").catch(() => {});
    return result;
  });
}
export async function importMemoryFile(
  company: string,
  scope: MemoryScope,
  file: File,
) {
  if (file.size > 10 * 1024 * 1024) throw Error("Choose a file under 10 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  const response = await fetch(url(company, scope, "/import"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Control-Station-Memory": "1",
    },
    body: JSON.stringify({ name: file.name, base64: btoa(binary) }),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error ?? "Import failed.");
  return result;
}
export function originalMemoryUrl(
  company: string,
  scope: MemoryScope,
  id: string,
) {
  return `${url(company, scope, "/original")}&id=${encodeURIComponent(id)}`;
}
export function useMemory(company: string, scope: MemoryScope = "company") {
  const s = session(company, scope);
  useEffect(() => {
    void refreshMemory(company, scope).catch(() => {});
    const refresh = () => {
      if (!document.hidden) void refreshMemory(company, scope).catch(() => {});
    };
    const interval = setInterval(refresh, 10000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [company, scope]);
  return useSyncExternalStore(subscribe, () => s.state);
}
