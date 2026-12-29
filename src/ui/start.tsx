"use client";
import { ArrowUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { api, ensureSession, showError } from "./client";
import { Spinner } from "./parts";

/** Opens the editor, starting a guest session when there is none. */
export function useStart() {
  const router = useRouter(), [busy, setBusy] = useState(false);
  const start = async (o: { template?: string; prompt?: string; remix?: string } = {}) => {
    setBusy(true);
    try {
      await ensureSession();
      const w = o.remix ? await api<{ id: string }>(`/api/apps/${o.remix}`, { body: { do: "remix" } }) : await api<{ id: string }>("/api/workflows", { body: { template: o.template, ...(o.prompt && { name: o.prompt.slice(0, 60) }) }, retry: true });
      if (o.prompt) try { sessionStorage.setItem(`prompt:${w.id}`, o.prompt); } catch { /* blocked */ }
      router.push(`/w/${w.id}`);
    } catch (e) { showError(e); setBusy(false); }
  };
  return { start, busy };
}
export function StartButton({ children, className = "btn", ...o }: { children: ReactNode; className?: string; template?: string; remix?: string }) {
  const { start, busy } = useStart();
  return <button className={className} disabled={busy} onClick={() => void start(o)}>{busy && <Spinner />}{children}</button>;
}
export function PromptBox({ autoFocus, placeholder = "Describe a workflow", ideas }: { autoFocus?: boolean; placeholder?: string; ideas?: string[] }) {
  const { start, busy } = useStart(), [text, setText] = useState("");
  const go = (t = text) => { if (t.trim() && !busy) void start({ prompt: t.trim() }); };
  return (
    <div><form onSubmit={(e) => { e.preventDefault(); go(); }} className="flex items-end gap-2 rounded-2xl border border-line-strong bg-surface p-2 pl-4 text-left focus-within:border-brand">
      <textarea aria-label="Describe a workflow" autoFocus={autoFocus} rows={1} className="max-h-40 min-h-9 flex-1 resize-none bg-transparent py-1.5 outline-none field-sizing-content placeholder:text-faint" placeholder={placeholder} value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(); } }} />
      <button className="btn btn-main size-9! rounded-xl! p-0!" aria-label="Build it" disabled={busy || !text.trim()}>{busy ? <Spinner /> : <ArrowUp className="size-4" />}</button></form>
      {ideas && <div className="mt-3 flex flex-wrap justify-center gap-2">{ideas.map((i) => <button key={i} disabled={busy} className="btn btn-sm rounded-full! text-dim" onClick={() => go(i)}>{i}</button>)}</div>}</div>
  );
}
