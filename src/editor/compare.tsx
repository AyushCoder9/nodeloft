"use client";
import { Check, Plus, X } from "lucide-react";
import { useState } from "react";
import { modelLabel, MODELS } from "@/ai/models";
import type { NodeOutcome } from "@/engine/types";
import { getDef } from "@/nodes/defs";
import type { RunView } from "@/server/runs";
import { api, ApiError, showError, took } from "@/ui/client";
import { Dialog, Spinner } from "@/ui/parts";
import { Values } from "@/ui/values";
import { ModelSelect } from "./fields";
import { useEditor } from "./store";

interface Variant { model: string; prompt: string; state: "idle" | "running" | NodeOutcome }

/** Runs one node several ways at once and puts the winner back on the canvas. */
export function Compare({ id, onClose }: { id: string; onClose: () => void }) {
  const node = useEditor((s) => s.byId[id])!, def = getDef(node.type)!, model = def.params.find((p) => p.kind === "model")!, promptId = def.params.find((p) => p.kind === "textarea")?.id ?? "prompt", family = model.kind === "model" ? model.family : "text";
  const wired = useEditor((s) => s.graph.edges.some((e) => e.to === id && e.toPort === promptId)), own = String(node.params[promptId] ?? ""), now = String(node.params[model.id]), free = MODELS.filter((m) => m.family === family && m.access === "free" && (node.type !== "ai.edit" || m.edits)).map((m) => m.id);
  const [list, setList] = useState<Variant[]>(() => [now, free.find((m) => m !== now) ?? now].map((m) => ({ model: m, prompt: own, state: "idle" }))), busy = list.some((v) => v.state === "running");
  const edit = (i: number, p: Partial<Variant>) => setList((l) => l.map((v, n) => (n === i ? { ...v, ...p } : v)));
  const run = async () => {
    const s = useEditor.getState();
    setList((l) => l.map((v) => ({ ...v, state: "running" })));
    await Promise.all(list.map(async (v, i) => {
      try {
        // Same model and prompt twice still gives two different results.
        const twin = list.slice(0, i).filter((o) => o.model === v.model && o.prompt === v.prompt).length, graph = { ...s.graph, nodes: s.graph.nodes.map((n) => (n.id === id ? { ...n, roll: (n.roll ?? 0) + twin * 1000, params: { ...n.params, [model.id]: v.model, [promptId]: v.prompt } } : n)) };
        let r = await api<RunView>("/api/runs", { body: { workflow: s.id, graph, targets: [id], source: "compare" } });
        while (!r.endedAt) { await new Promise((ok) => setTimeout(ok, 700)); r = await api<RunView>(`/api/runs/${r.id}`); }
        edit(i, { state: r.results[id] ?? { status: "failed", outputs: {}, error: "An earlier node failed." } });
      } catch (e) { edit(i, { state: { status: "failed", outputs: {}, error: e instanceof ApiError ? e.message : "This variant did not finish.", hint: e instanceof ApiError ? e.hint : undefined } }); if (!(e instanceof ApiError)) showError(e); }
    }));
  };
  const use = (v: Variant) => { const s = useEditor.getState(); s.change([{ do: "set", id, params: { [model.id]: v.model, ...(!wired && { [promptId]: v.prompt }) } }]); if (typeof v.state === "object") useEditor.setState({ results: { ...s.results, [id]: v.state } }); void s.start([id]); onClose(); };
  return (
    <Dialog open onClose={onClose} title={`Compare: ${node.title || def.title}`} wide foot={<><button className="btn mr-auto" disabled={busy || list.length >= 4} onClick={() => setList((l) => [...l, { ...l.at(-1)!, state: "idle" }])}><Plus className="size-4" />Add variant</button><button className="btn btn-main" disabled={busy} onClick={() => void run()}>{busy ? <Spinner /> : null}Run {list.length} variants</button></>}>
      <div className="grid gap-4 md:grid-cols-2">{list.map((v, i) => (
        <section key={i} className="card space-y-3 p-4"><header className="flex items-center justify-between"><h3 className="text-sm font-semibold">Variant {String.fromCharCode(65 + i)}</h3>{list.length > 2 && !busy && <button className="btn btn-quiet btn-icon size-7!" aria-label="Remove variant" onClick={() => setList((l) => l.filter((_, n) => n !== i))}><X className="size-4" /></button>}</header>
          <ModelSelect label={`Model for variant ${i + 1}`} family={family} value={v.model} disabled={busy} edit={node.type === "ai.edit"} onChange={(m) => edit(i, { model: m, state: "idle" })} />
          {!wired && <textarea aria-label={`Prompt for variant ${i + 1}`} className="field" rows={3} value={v.prompt} disabled={busy} onChange={(e) => edit(i, { prompt: e.target.value, state: "idle" })} />}
          {v.state === "running" ? <div className="skeleton h-32" /> : typeof v.state === "object" && (v.state.status === "failed" || v.state.status === "skipped" ? <p className="rounded-lg bg-bad-soft p-3 text-sm"><b className="text-bad">{v.state.error}</b> {v.state.hint}</p> : <><div className="max-h-96 overflow-y-auto"><Values values={Object.values(v.state.outputs).flat()} /></div><div className="flex items-center justify-between text-xs text-faint"><span>{[modelLabel(v.state.model ?? v.model), took(v.state.ms), v.state.tokens ? `${v.state.tokens.toLocaleString()} tokens` : ""].filter(Boolean).join(" · ")}</span><button className="btn btn-sm" onClick={() => use(v)}><Check className="size-3.5" />Use this</button></div></>)}
        </section>))}</div>
    </Dialog>
  );
}
