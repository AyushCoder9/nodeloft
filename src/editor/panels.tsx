"use client";
import { ArrowUp, ChevronRight, Dices, GitCompareArrows, History, Play, RotateCw, Square, Trash2, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import type { AgentMode } from "@/agent/types";
import { modelLabel } from "@/ai/models";
import { diffGraphs } from "@/engine/commands";
import type { Graph } from "@/engine/types";
import { getDef } from "@/nodes/defs";
import type { RunView } from "@/server/runs";
import { ago, api, showError, toast, took } from "@/ui/client";
import { NodeIcon, Spinner } from "@/ui/parts";
import { RichText } from "@/ui/rich-text";
import { Values } from "@/ui/values";
import { ParamField } from "./fields";
import { useEditor } from "./store";

// ── Agent ────────────────────────────────────────────────────────────────
const MODES: { id: AgentMode; label: string; help: string }[] = [{ id: "ask", label: "Ask", help: "Answers questions. Changes nothing." }, { id: "plan", label: "Plan", help: "Shows a preview. You decide." }, { id: "auto", label: "Auto", help: "Builds and runs on its own, with free models or your own keys." }];
const IDEAS = ["Turn a product photo into three ad posters", "Read an article and make a two-minute audio version", "Write a caption for a photo in five languages"];

export function AgentPanel() {
  const { chat, agentBusy, agentSteps, agentText, mode, draft } = useEditor(useShallow((s) => ({ chat: s.chat, agentBusy: s.agentBusy, agentSteps: s.agentSteps, agentText: s.agentText, mode: s.mode, draft: s.draft }))), { ask, stopAgent, setMode, keepDraft, dropDraft, loadChat } = useEditor.getState(), empty = useEditor((s) => !s.graph.nodes.length), id = useEditor((s) => s.id), [text, setText] = useState(""), end = useRef<HTMLDivElement>(null);
  useEffect(() => { void loadChat(); }, [id, loadChat]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [chat.length, agentText, agentSteps.length, draft]);
  const send = (t = text) => { if (t.trim() && !agentBusy) { setText(""); void ask(t.trim()); } }, last = chat.at(-1);
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
        {!chat.length && !agentBusy && <div><p className="font-semibold">What should this workflow do?</p><p className="mt-1 text-sm text-dim">Describe it in your own words. You will see a preview before anything changes.</p>{empty && <div className="mt-4 space-y-2">{IDEAS.map((i) => <button key={i} className="card flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm hover:border-line-strong" onClick={() => send(i)}>{i}<ChevronRight className="size-4 shrink-0 text-faint" /></button>)}</div>}</div>}
        {chat.map((m, i) => m.role === "user" ? <div key={i} className="ml-8 w-fit max-w-full justify-self-end whitespace-pre-wrap rounded-2xl rounded-br-md bg-raised px-3.5 py-2 text-sm">{m.text}</div> : (
          <div key={i} className="text-sm leading-relaxed">{Boolean(m.steps?.length) && <p className="mb-1 text-xs text-faint">{[...new Set(m.steps)].join(" · ")}</p>}<div><RichText text={m.text} /></div>
            {m.ask && <div className="mt-2"><p className="font-medium">{m.ask.question}</p>{m === last && !agentBusy && <div className="mt-2 flex flex-wrap gap-2">{m.ask.options.map((o) => <button key={o} className="btn btn-sm h-auto! whitespace-normal! py-1.5 text-left" onClick={() => send(o)}>{o}</button>)}</div>}</div>}
          </div>))}
        {agentBusy && <div className="text-sm leading-relaxed"><p className="mb-1 flex items-center gap-2 text-xs text-brand-text"><Spinner className="size-3" />{agentSteps.at(-1) ?? "Thinking"}</p><p className="whitespace-pre-wrap">{agentText}</p></div>}
        {draft?.from === "agent" && !agentBusy && <div className="rounded-xl border border-violet/60 bg-surface p-3 text-sm"><p className="font-medium">Preview: {summary(draft.graph)}</p><p className="mt-0.5 text-dim">Dashed nodes are new. Nothing is changed yet.</p><div className="mt-3 flex gap-2"><button className="btn btn-main btn-sm flex-1" onClick={keepDraft}>Accept</button><button className="btn btn-sm flex-1" onClick={dropDraft}>Discard</button></div></div>}
        <div ref={end} />
      </div>
      <div className="border-t p-3">
        <div className="rounded-xl border bg-bg focus-within:border-brand">
          <textarea aria-label="Message to the agent" rows={3} className="block w-full resize-none bg-transparent px-3 pt-2.5 text-sm outline-none placeholder:text-faint" placeholder={empty ? "Describe a workflow" : "Ask for a change"} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
          <div className="flex items-center justify-between p-2">
            <div className="flex rounded-lg bg-raised p-0.5" role="group" aria-label="Agent mode">{MODES.map((m) => <button key={m.id} title={m.help} aria-pressed={mode === m.id} onClick={() => setMode(m.id)} className={`rounded-md px-2 py-0.5 text-xs ${mode === m.id ? "bg-surface font-medium" : "text-dim hover:text-fg"}`}>{m.label}</button>)}</div>
            {agentBusy ? <button className="btn btn-icon size-8!" onClick={stopAgent} aria-label="Stop the agent"><Square className="size-3 fill-current" /></button> : <button className="btn btn-main btn-icon size-8!" onClick={() => send()} disabled={!text.trim()} aria-label="Send"><ArrowUp className="size-4" /></button>}
          </div>
        </div>
      </div>
    </div>
  );
}
function summary(next: Graph) { const g = useEditor.getState().graph, d = diffGraphs(g, next), had = new Set(g.nodes.map((n) => n.id)), add = d.nodes.filter((n) => !had.has(n.id)).length, part = (n: number, w: string) => (n ? `${n} ${w}` : ""); return [part(add, "new"), part(d.nodes.length - add, "changed"), part(d.gone.length, "removed")].filter(Boolean).join(", ") || (d.edges.length || d.cut.length ? "wires changed" : "no changes"); }

// ── Node settings ────────────────────────────────────────────────────────
export function NodePanel({ onCompare }: { onCompare: (id: string) => void }) {
  const selection = useEditor((s) => s.selection), byId = useEditor((s) => s.byId), edges = useEditor((s) => s.graph.edges), results = useEditor((s) => s.results), issues = useEditor((s) => s.issues), locked = useEditor((s) => s.readOnly || Boolean(s.draft)), { change, start } = useEditor.getState();
  if (selection.length > 1) return <div className="space-y-3 p-4 text-sm"><p className="font-semibold">{selection.length} nodes selected</p><button className="btn w-full" onClick={() => void start(selection)}><Play className="size-4" />Run these</button><button className="btn btn-bad w-full" disabled={locked} onClick={() => change([{ do: "remove", ids: selection }])}><Trash2 className="size-4" />Delete</button></div>;
  const node = byId[selection[0] ?? ""], def = node && getDef(node.type);
  if (!node || !def) return <p className="p-4 text-sm text-dim">Select a node to see its settings and results.</p>;
  const mine = issues.filter((i) => i.node === node.id), r = results[node.id], ai = node.type.startsWith("ai.") && def.params.some((p) => p.kind === "model");
  return (
    <div className="space-y-5 p-4" key={node.id}>
      <div><div className="flex items-center gap-2"><NodeIcon name={def.icon} className="size-4 text-dim" /><input aria-label="Node name" className="min-w-0 flex-1 rounded bg-transparent font-semibold outline-none focus:bg-raised" value={node.title ?? ""} placeholder={def.title} disabled={locked} onChange={(e) => change([{ do: "set", id: node.id, title: e.target.value }], `${node.id}.title`)} /></div><p className="mt-1 text-sm text-dim">{def.description}</p></div>
      {mine.map((i) => <p key={i.message} className="rounded-lg border border-warn/50 px-3 py-2 text-sm">{i.message}</p>)}
      {def.params.map((p) => <ParamField key={p.id} node={node} def={p} wired={edges.some((e) => e.to === node.id && e.toPort === p.id)} />)}
      {node.type.startsWith("input.") && <label className="flex items-start justify-between gap-3 rounded-lg border p-3 text-sm"><span><span className="font-medium">Ask for this in the app</span><span className="block text-dim">People using the published app fill it in.</span></span><input type="checkbox" role="switch" className="mt-0.5 size-4 accent-(--brand)" checked={Boolean(node.exposed)} disabled={locked} onChange={(e) => change([{ do: "set", id: node.id, exposed: e.target.checked }])} /></label>}
      {!def.decorative && <div className="grid grid-cols-2 gap-2"><button className="btn" onClick={() => void start([node.id])}><Play className="size-4" />Run</button>{ai ? <button className="btn" onClick={() => onCompare(node.id)}><GitCompareArrows className="size-4" />Compare</button> : <span />}{node.type.startsWith("ai.") && <button className="btn" disabled={locked} onClick={() => { if (change([{ do: "set", id: node.id, roll: (node.roll ?? 0) + 1 }])) void start([node.id]); }}><Dices className="size-4" />New result</button>}<button className="btn btn-bad" disabled={locked} onClick={() => change([{ do: "remove", ids: [node.id] }])}><Trash2 className="size-4" />Delete</button></div>}
      {r && !def.decorative && <section><h3 className="label mb-2">Last result</h3><p className="mb-2 text-xs text-faint">{[r.status === "cached" ? "Saved result" : r.status, r.ms ? took(r.ms) : "", r.model ? modelLabel(r.model) : "", r.tokens ? `${r.tokens.toLocaleString()} tokens` : ""].filter(Boolean).join(" · ")}</p>{r.error && <p className="text-sm text-bad">{r.error}</p>}<Values values={Object.values(r.outputs).flat()} /></section>}
    </div>
  );
}

// ── Runs ─────────────────────────────────────────────────────────────────
const TONE: Record<string, string> = { done: "bg-ok", partial: "bg-warn", failed: "bg-bad", cancelled: "bg-faint", running: "bg-brand", waiting: "bg-warn" }, WORD: Record<string, string> = { done: "Finished", partial: "Partly failed", failed: "Failed", cancelled: "Stopped", running: "Running", waiting: "Waiting for you" }, FROM: Record<string, string> = { app: "App", api: "API", mcp: "MCP", compare: "Comparison", agent: "Agent", editor: "" };

/** When each node ran, side by side, so it is easy to see what took the time and what was reused. */
function Timeline({ run }: { run: RunView }) {
  const from = Date.parse(run.startedAt), rows = run.nodes.map((n) => ({ ...n, r: run.results[n.id] })), worked = rows.filter((n) => n.r && n.r.status !== "cached" && (n.r.ms ?? 0) > 0), last = Math.max(1, ...worked.map((n) => (n.r!.startedAt ?? from) - from + (n.r!.ms ?? 0)));
  const tokens = rows.reduce((s, n) => s + (n.r?.status === "done" ? (n.r.tokens ?? 0) : 0), 0), reused = rows.filter((n) => n.r?.status === "cached").length;
  return (
    <div className="mt-2 space-y-1 rounded-lg border bg-bg p-3">
      <p className="mb-2 text-xs text-dim">{[`${took(worked.length ? last : 0) || "0 ms"} of work`, reused ? `${reused} reused` : "", tokens ? `${tokens.toLocaleString()} tokens` : ""].filter(Boolean).join(" · ")}</p>
      {rows.map((n) => { const r = n.r, bar = r && r.status !== "cached" && (r.ms ?? 0) > 0, left = bar ? (Math.max(0, (r.startedAt ?? from) - from) / last) * 100 : 0; return (
        <div key={n.id} className="grid grid-cols-[6.5rem_1fr_3rem] items-center gap-2 text-xs" title={r?.error}><button className="truncate text-left text-dim hover:text-fg" onClick={() => useEditor.getState().select([n.id])}>{n.title}</button><span className="relative h-2 rounded bg-raised">{bar && <span className={`absolute h-2 min-w-1 rounded ${r.status === "failed" ? "bg-bad" : "bg-brand"}`} style={{ left: `${Math.min(97, left)}%`, width: `${Math.max(2, Math.min(100 - left, ((r.ms ?? 0) / last) * 100))}%` }} />}</span><span className="text-right tabular-nums text-faint">{r?.status === "cached" ? <Zap className="ml-auto size-3" aria-label="Reused" /> : r?.status === "skipped" ? "skipped" : r?.status === "failed" ? "failed" : took(r?.ms || undefined)}</span></div>); })}
      {run.nodes.length > 0 && <button className="btn btn-quiet btn-sm mt-1 w-full" onClick={() => useEditor.getState().showRun(run)}><RotateCw className="size-3.5" />Show these results on the canvas</button>}
    </div>
  );
}
export function RunsPanel() {
  const runs = useEditor((s) => s.runs), [open, setOpen] = useState<string | null>(null), shown = open ?? runs?.[0]?.id;
  if (!runs) return <div className="p-4"><Spinner /></div>;
  if (!runs.length) return <p className="p-4 text-sm text-dim">No runs yet. Press Run to see how long each node takes and what is reused.</p>;
  return <ul className="divide-y">{runs.map((r) => <li key={r.id} className="px-4 py-3"><button className="flex w-full items-center gap-2.5 text-left text-sm" aria-expanded={shown === r.id} onClick={() => setOpen(shown === r.id ? "" : r.id)}><span className={`size-2 shrink-0 rounded-full ${TONE[r.status]}`} /><span className="flex-1 font-medium">{WORD[r.status]}{FROM[r.source] && <span className="font-normal text-faint"> · {FROM[r.source]}</span>}</span><span className="text-xs text-faint">{ago(r.startedAt)}</span></button>{shown === r.id && <Timeline run={r} />}</li>)}</ul>;
}

// ── Versions ─────────────────────────────────────────────────────────────
interface V { number: number; name: string | null; by: string; createdAt: string }
const BY: Record<string, string> = { you: "You", agent: "Agent", auto: "Automatic", publish: "Published" };
export function VersionsPanel() {
  const id = useEditor((s) => s.id), draft = useEditor((s) => s.draft), [list, setList] = useState<V[] | null>(null), [name, setName] = useState(""), { preview, keepDraft, dropDraft, flush } = useEditor.getState();
  const load = () => api<V[]>(`/api/workflows/${id}/versions`).then(setList, showError);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [id, Boolean(draft)]);
  return (
    <div className="flex h-full flex-col">
      <form className="flex gap-2 border-b p-3" onSubmit={async (e) => { e.preventDefault(); try { await flush(); await api(`/api/workflows/${id}/versions`, { body: { name, by: "you" } }); setName(""); toast.ok("Version saved."); void load(); } catch (x) { showError(x); } }}><input className="field" placeholder="Name this version" aria-label="Version name" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn" disabled={!name.trim()}>Save</button></form>
      {draft?.from === "version" && <div className="border-b border-violet/60 p-3 text-sm"><p className="font-medium">Looking at {draft.label}</p><p className="text-dim">Restoring means: {summary(draft.graph)}.</p><div className="mt-2 flex gap-2"><button className="btn btn-main btn-sm flex-1" onClick={() => { keepDraft(); toast.ok("Version restored.", { label: "Undo", run: () => useEditor.getState().undo() }); }}>Restore</button><button className="btn btn-sm flex-1" onClick={dropDraft}>Back to now</button></div></div>}
      <ul className="min-h-0 flex-1 divide-y overflow-y-auto">{list?.map((v) => <li key={v.number}><button className={`flex w-full items-start gap-3 px-4 py-2.5 text-left text-sm hover:bg-raised ${draft?.label === `version ${v.number}` ? "bg-raised" : ""}`} onClick={() => void api<{ graph: Graph }>(`/api/workflows/${id}/versions?n=${v.number}`).then((r) => preview(r.graph, `version ${v.number}`), showError)}><History className="mt-0.5 size-4 shrink-0 text-faint" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{v.name ?? `Version ${v.number}`}</span><span className="text-xs text-faint">{BY[v.by]} · {ago(v.createdAt)}</span></span></button></li>) ?? <li className="p-4"><Spinner /></li>}</ul>
    </div>
  );
}
