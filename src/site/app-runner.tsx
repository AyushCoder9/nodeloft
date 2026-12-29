"use client";
import { Flag, Play, Square } from "lucide-react";
import { useState } from "react";
import type { Graph, NodeOutcome, PortDef, Value } from "@/engine/types";
import { FileField } from "@/ui/asset-picker";
import { api, ensureSession, type FileValue, showError, toast } from "@/ui/client";
import { Dialog, Spinner } from "@/ui/parts";
import { StartButton } from "@/ui/start";
import { useRun } from "@/ui/use-run";
import { Values } from "@/ui/values";

export interface AppView { slug: string; name: string; description: string; author: string; owner: boolean; inputs: (PortDef & { value: unknown })[]; outputs: { id: string; label: string; node: string; port: string }[]; results: Record<string, NodeOutcome>; feeds: Record<string, string[]>; questions: Record<string, string> }

export function AppRunner({ app }: { app: AppView }) {
  const [values, setValues] = useState<Record<string, unknown>>(() => Object.fromEntries(app.inputs.map((q) => [q.id, q.value]))), run = useRun(app.results), [report, setReport] = useState<string | null>(null), example = run.status === "idle", waiting = Object.entries(run.nodes).find(([, s]) => s === "waiting")?.[0], failed = Object.values(run.results).filter((r) => r.status === "failed"), total = Object.keys(run.nodes).length, done = Object.values(run.nodes).filter((s) => !["queued", "running", "waiting"].includes(s)).length;
  const ready = app.inputs.every((q) => (q.type === "text" ? String(values[q.id] ?? "").trim() : values[q.id]));
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6"><header className="mb-8"><h1 className="text-3xl font-semibold sm:text-4xl">{app.name}</h1>{app.description && <p className="mt-2 max-w-2xl text-lg text-dim">{app.description}</p>}<p className="mt-2 text-sm text-faint">By {app.author}</p></header>
      <div className="grid gap-8 lg:grid-cols-[340px_1fr]">
        <form className="space-y-5 lg:sticky lg:top-20 lg:self-start" onSubmit={(e) => { e.preventDefault(); if (ready && !run.busy) void run.start(`/api/apps/${app.slug}`, { do: "run", inputs: values }); }}>
          {app.inputs.map((q) => <div key={q.id}><label htmlFor={q.id} className="label mb-1.5 block">{q.label}</label>{q.type === "text" ? <textarea id={q.id} className="field max-h-72 field-sizing-content" rows={3} value={String(values[q.id] ?? "")} maxLength={20000} onChange={(e) => setValues({ ...values, [q.id]: e.target.value })} /> : <Lazy><FileField kind={q.type as "image"} value={values[q.id] as FileValue | null} onChange={(f) => setValues({ ...values, [q.id]: f })} disabled={run.busy} /></Lazy>}</div>)}
          {run.busy ? <button type="button" className="btn h-10 w-full" onClick={() => void run.stop()}><Square className="size-3 fill-current" />Stop{total > 0 && ` (${done} of ${total})`}</button> : <button className="btn btn-main h-10 w-full" disabled={!ready}><Play className="size-3.5 fill-current" />Run</button>}
          <div className="flex justify-between"><StartButton remix={app.slug} className="btn btn-quiet btn-sm">{app.owner ? "Copy to my workflows" : "Remix this"}</StartButton>{!app.owner && <button type="button" className="btn btn-quiet btn-sm" onClick={() => setReport("")}><Flag className="size-3.5" />Report</button>}</div>
        </form>
        <section aria-live="polite" className="space-y-6">
          {waiting && <div className="rounded-xl border border-warn p-4"><p className="font-semibold">{app.questions[waiting] ?? "Continue?"}</p>{app.feeds[waiting]?.map((n) => <div key={n} className="mt-3 max-w-sm"><Values values={Object.values(run.results[n]?.outputs ?? {}).flat()} /></div>)}<div className="mt-3 flex gap-2"><button className="btn btn-main" onClick={() => void run.approve(waiting, true)}>Yes, continue</button><button className="btn" onClick={() => void run.approve(waiting, false)}>No</button></div></div>}
          {!run.busy && !example && failed.map((r, i) => <p key={i} className="rounded-xl bg-bad-soft p-4 text-sm"><b className="text-bad">{r.error}</b> {r.hint}</p>)}
          {example && Object.keys(app.results).length > 0 && <p className="text-sm text-faint">Example result</p>}
          {app.outputs.map((o) => { const v: Value[] = run.results[o.node]?.outputs[o.port] ?? [], live = app.feeds[o.id]?.map((n) => run.live[n]).filter(Boolean).join("\n"); return <div key={o.id}><h2 className="mb-2 font-semibold">{o.label}</h2>{v.length ? <Values values={v} /> : live ? <p className="whitespace-pre-wrap rounded-lg border p-3 text-sm leading-relaxed">{live}</p> : run.busy ? <div className="skeleton h-40" /> : <p className="rounded-lg border border-dashed p-6 text-center text-sm text-faint">{run.status === "idle" ? "Press Run to make this." : "No result"}</p>}</div>; })}
        </section></div>
      <Dialog open={report !== null} onClose={() => setReport(null)} title="Report this app" foot={<button className="btn btn-main" disabled={(report ?? "").trim().length < 3} onClick={async () => { try { await ensureSession(); await api(`/api/apps/${app.slug}`, { body: { do: "report", reason: report } }); toast.ok("Thank you. We will look at it."); setReport(null); } catch (e) { showError(e); } }}>Send report</button>}><label className="block"><span className="label mb-1.5 block">What is wrong with it?</span><textarea className="field" rows={3} value={report ?? ""} onChange={(e) => setReport(e.target.value)} /></label></Dialog>
    </div>
  );
}
/** Uploading needs a session, so one is opened the first time someone reaches for the file field. */
function Lazy({ children }: { children: React.ReactNode }) { const [ok, set] = useState(false); return <div onPointerEnter={() => { if (!ok) { set(true); void ensureSession().catch(() => {}); } }} onFocusCapture={() => { if (!ok) { set(true); void ensureSession().catch(() => {}); } }}>{children}</div>; }
export type { Graph };
export { Spinner };
