"use client";
import { create } from "zustand";

export class ApiError extends Error { constructor(message: string, public status: number, public hint?: string, public data?: Record<string, unknown>) { super(message); } }

export async function api<T = unknown>(url: string, o: { method?: string; body?: unknown; signal?: AbortSignal; keepalive?: boolean; retry?: boolean } = {}): Promise<T> {
  const method = o.method ?? (o.body === undefined ? "GET" : "POST"), again = o.retry ?? method !== "POST";
  let r: Response | undefined;
  // A dropped or hanging connection is tried once more, when repeating the request is harmless.
  for (let i = 0; !r; i++) {
    const limit = AbortSignal.timeout(again ? 20_000 : 60_000);
    try { r = await fetch(url, { method, headers: o.body === undefined ? undefined : { "content-type": "application/json" }, body: o.body === undefined ? undefined : JSON.stringify(o.body), signal: o.signal ? AbortSignal.any([o.signal, limit]) : limit, keepalive: o.keepalive }); }
    catch (e) { if (o.signal?.aborted) throw e; if (!again || i > 0) throw new ApiError("The connection was lost.", 0, "Check your internet and try again."); await new Promise((ok) => setTimeout(ok, 800)); }
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(data.error ?? data.message ?? "Something went wrong.", r.status, data.hint, data);
  return data as T;
}

/** Makes sure there is a session, opening a guest one when needed. */
export async function ensureSession(): Promise<void> {
  const s = await api<{ user?: unknown } | null>("/api/auth/get-session").catch(() => null);
  if (!s?.user) await api("/api/auth/sign-in/anonymous", { body: {}, retry: true });
}

export interface Toast { id: number; text: string; hint?: string; tone: "ok" | "bad" | "info"; action?: { label: string; run: () => void } }
export const useToasts = create<{ list: Toast[]; add: (t: Omit<Toast, "id">) => void; drop: (id: number) => void }>((set) => ({
  list: [],
  add: (t) => { const id = Date.now() + Math.random(); set((s) => ({ list: [...s.list.slice(-3), { ...t, id }] })); setTimeout(() => set((s) => ({ list: s.list.filter((x) => x.id !== id) })), t.tone === "bad" ? 9000 : 4500); },
  drop: (id) => set((s) => ({ list: s.list.filter((x) => x.id !== id) })),
}));
export const toast = { ok: (text: string, action?: Toast["action"]) => useToasts.getState().add({ text, tone: "ok", action }), info: (text: string, hint?: string) => useToasts.getState().add({ text, hint, tone: "info" }), bad: (text: string, hint?: string, action?: Toast["action"]) => useToasts.getState().add({ text, hint, tone: "bad", action }) };
export function showError(e: unknown) {
  if (e instanceof DOMException && e.name === "AbortError") return;
  if (e instanceof ApiError) toast.bad(e.message, e.hint, e.data?.needsKey || e.data?.limit ? { label: "Settings", run: () => { location.href = "/settings"; } } : undefined);
  else { console.error(e); toast.bad("Something went wrong.", "Please try again."); }
}

export interface AssetItem { id: string; kind: "image" | "video" | "audio"; name: string; bytes: number; width: number | null; height: number | null; seconds: number | null; hash: string; source: string; madeWith: { node?: string; prompt?: string; model?: string } | null; folder: string | null; favorite: boolean; createdAt: string }
export interface FileValue { t: "image" | "video" | "audio"; asset: string; hash: string; w?: number; h?: number; name: string }

/** Sends a file straight to storage, reports progress, and returns the value a node keeps. */
export async function uploadFile(file: File, onProgress?: (share: number) => void): Promise<FileValue> {
  const up = await api<{ id: string; url: string; headers: Record<string, string> }>("/api/assets", { body: { name: file.name || "Pasted file", mime: file.type, size: file.size } });
  const send = () => new Promise<void>((ok, no) => {
    const x = new XMLHttpRequest();
    x.open("PUT", up.url);
    for (const [k, v] of Object.entries(up.headers)) x.setRequestHeader(k, v);
    // A connection that goes quiet for 20 seconds is dropped and tried once more.
    let quiet: ReturnType<typeof setTimeout>;
    const alive = () => { clearTimeout(quiet); quiet = setTimeout(() => x.abort(), 20_000); };
    alive();
    x.upload.onprogress = (e) => { alive(); if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    x.onloadend = () => clearTimeout(quiet);
    x.onabort = () => no(new ApiError("The upload stopped responding.", 0, "Check your connection and try again."));
    x.onload = () => (x.status < 300 ? ok() : no(new ApiError("The upload was refused.", x.status, "Please try again.")));
    x.onerror = () => no(new ApiError("The upload was interrupted.", 0, "Check your connection and try again."));
    x.send(file);
  });
  await send().catch(send);
  const a = await api<{ id: string; kind: FileValue["t"]; name: string; hash: string; width: number | null; height: number | null }>(`/api/assets/${up.id}`, { method: "POST" });
  return { t: a.kind, asset: a.id, hash: a.hash, name: a.name, ...(a.width && { w: a.width }), ...(a.height && { h: a.height }) };
}
export const fileUrl = (asset: string, small = false) => (asset.startsWith("tpl_") ? `/templates/files/${asset.slice(4)}` : `/f/${asset}${small ? "?s=t" : ""}`);

/** Reads newline-separated JSON as it arrives. The server sends a blank line every few seconds, so silence means the connection is gone. */
export async function* readLines<T>(res: Response): AsyncGenerator<T> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    let quiet: ReturnType<typeof setTimeout> | undefined;
    const { done, value } = await Promise.race([reader.read(), new Promise<never>((_, no) => { quiet = setTimeout(() => no(new ApiError("The connection was lost.", 0, "Check your internet and try again.")), 15_000); })]).finally(() => clearTimeout(quiet)).catch((e) => { void reader.cancel().catch(() => {}); throw e instanceof TypeError ? new ApiError("The connection was lost.", 0, "Check your internet and try again.") : e; });
    buf += value ?? "";
    const lines = buf.split("\n");
    buf = done ? "" : lines.pop()!;
    for (const l of lines) if (l.trim()) yield JSON.parse(l) as T;
    if (done) return;
  }
}
export const ago = (d: string | number | Date) => { const s = (Date.now() - new Date(d).getTime()) / 1000; return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : s < 604800 ? `${Math.floor(s / 86400)} d ago` : new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }); };
export const took = (ms?: number) => (ms == null ? "" : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
