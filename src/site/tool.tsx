"use client";
import { Workflow } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { GraphNode } from "@/engine/types";
import { defaultParams, getDef } from "@/nodes/defs";
import { TOOLS, toolGraph, type ToolId } from "@/lib/tools";
import { FileField } from "@/ui/asset-picker";
import { api, type FileValue, showError, took } from "@/ui/client";
import { Spinner } from "@/ui/parts";
import { useRun } from "@/ui/use-run";
import { Values } from "@/ui/values";
import { ModelSelect } from "@/editor/fields";
import { modelLabel } from "@/ai/models";

export function Tool({ id }: { id: ToolId }) {
  const t = TOOLS[id], def = getDef(t.node)!, [params, setParams] = useState<Record<string, unknown>>(() => defaultParams(def)), [file, setFile] = useState<FileValue | null>(null), [roll, setRoll] = useState(0), run = useRun(), router = useRouter(), r = run.results.make, set = (k: string, v: unknown) => setParams((p) => ({ ...p, [k]: v }));
  const ready = (!t.file || file) && (!t.prompt || String(params.prompt ?? "").trim());
  const go = () => { void run.start("/api/tools", { tool: id, params, file }); setRoll(roll + 1); };
  return (
    <div className="grid gap-8 lg:grid-cols-[360px_1fr]">
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (ready && !run.busy) go(); }}><div><h1 className="text-2xl font-semibold">{t.title}</h1><p className="mt-1 text-dim">{t.line}</p></div>
        {t.file && <FileField kind="image" value={file} onChange={setFile} disabled={run.busy} />}
        {t.prompt && <label className="block"><span className="label mb-1.5 block">{id === "edit" ? "Instruction" : "Prompt"}</span><textarea className="field" rows={4} placeholder={t.prompt} value={String(params.prompt ?? "")} onChange={(e) => set("prompt", e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && ready) go(); }} /></label>}
        {def.params.filter((p) => (t.params as readonly string[]).includes(p.id)).map((p) => <div key={p.id}>{p.kind === "toggle" ? <label className="flex items-center justify-between text-sm"><span className="label">{p.label}</span><input type="checkbox" role="switch" className="size-4 accent-(--brand)" checked={Boolean(params[p.id])} onChange={(e) => set(p.id, e.target.checked)} /></label> : <><span className="label mb-1.5 block">{p.label}{p.kind === "slider" && <span className="float-right tabular-nums text-faint">{String(params[p.id])}{p.unit}</span>}</span>{p.kind === "select" ? <select aria-label={p.label} className="field" value={String(params[p.id])} onChange={(e) => set(p.id, e.target.value)}>{p.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select> : p.kind === "model" ? <ModelSelect label={p.label} family={p.family} edit={id === "edit"} value={String(params[p.id])} onChange={(v) => set(p.id, v)} /> : p.kind === "slider" ? <input aria-label={p.label} type="range" className="w-full accent-(--brand)" min={p.min} max={p.max} step={p.step} value={Number(params[p.id])} onChange={(e) => set(p.id, Number(e.target.value))} /> : null}</>}</div>)}
        <button className="btn btn-main h-10 w-full" disabled={!ready || run.busy}>{run.busy && <Spinner />}{run.busy ? "Working" : id === "enhance" ? "Enhance" : "Create"}</button></form>
      <section aria-live="polite" className="card grid min-h-96 place-items-center p-5">{run.busy ? <div className="skeleton aspect-square w-full max-w-lg" /> : r?.status === "failed" ? <div className="max-w-sm text-center"><p className="font-semibold text-bad">{r.error}</p><p className="mt-1 text-dim">{r.hint}</p></div> : r?.outputs ? <div className="w-full max-w-2xl"><Values values={Object.values(r.outputs).flat()} /><div className="mt-3 flex items-center justify-between text-sm text-faint"><span>{[r.model && modelLabel(r.model), took(r.ms)].filter(Boolean).join(" · ")}</span><button className="btn btn-sm" onClick={async () => { try { const w = await api<{ id: string }>("/api/workflows", { body: { name: String(params.prompt ?? t.title).slice(0, 60) || t.title, graph: toolGraph(id, params, file) } }); router.push(`/w/${w.id}`); } catch (e) { showError(e); } }}><Workflow className="size-3.5" />Open on canvas</button></div></div> : <p className="text-faint">Your result appears here and in Assets.</p>}</section>
    </div>
  );
}
export type { GraphNode };
