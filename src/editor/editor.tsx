"use client";
import { ReactFlowProvider, useReactFlow, useViewport } from "@xyflow/react";
import { Bot, CloudOff, Copy, Download, History, Keyboard, ListChecks, Maximize, Menu, Minus, PanelRight, Play, Plus, Redo2, Send, SlidersHorizontal, Square, Trash2, Undo2, Upload, Wand2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import type { Graph, NodeOutcome } from "@/engine/types";
import { tidy } from "@/engine/layout";
import { api, showError, toast } from "@/ui/client";
import { Mark } from "@/ui/logo";
import { Dialog, Kbd, Spinner } from "@/ui/parts";
import { AddMenu } from "./add-menu";
import { Canvas } from "./canvas";
import { Compare } from "./compare";
import { AgentPanel, NodePanel, RunsPanel, VersionsPanel } from "./panels";
import { Publish } from "./publish";
import { type Panel, useEditor } from "./store";

const TABS: { id: Panel; label: string; icon: typeof Bot }[] = [{ id: "agent", label: "Agent", icon: Bot }, { id: "node", label: "Settings", icon: SlidersHorizontal }, { id: "runs", label: "Runs", icon: ListChecks }, { id: "versions", label: "Versions", icon: History }];
const KEYS = [["Run everything", "⌘ Enter"], ["Add a node", "/ or double-click"], ["Undo and redo", "⌘ Z, ⇧ ⌘ Z"], ["Copy, paste, duplicate", "⌘ C, ⌘ V, ⌘ D"], ["Select several", "Shift and click or drag"], ["Delete", "Backspace"], ["Fit to screen", "F"], ["Paste an image, link or text", "⌘ V"]];

function SaveState() {
  const s = useEditor((x) => x.save);
  return <span className="hidden text-xs text-faint sm:flex sm:items-center sm:gap-1.5" role="status">{s === "saved" ? "Saved" : s === "offline" ? <span className="flex items-center gap-1 text-warn"><CloudOff className="size-3.5" />Kept in this browser</span> : "Saving…"}</span>;
}
function Zoom() {
  const { zoom } = useViewport(), f = useReactFlow();
  return <div className="absolute bottom-4 left-4 z-10 flex items-center rounded-lg border bg-surface shadow-pop"><button className="btn btn-quiet btn-icon" aria-label="Zoom out" onClick={() => void f.zoomOut()}><Minus className="size-4" /></button><button className="w-12 text-center text-xs tabular-nums text-dim" title="Reset zoom" onClick={() => void f.zoomTo(1)}>{Math.round(zoom * 100)}%</button><button className="btn btn-quiet btn-icon" aria-label="Zoom in" onClick={() => void f.zoomIn()}><Plus className="size-4" /></button><button className="btn btn-quiet btn-icon" aria-label="Fit to screen" title="Fit to screen (F)" onClick={() => void f.fitView({ padding: 60, maxZoom: 1 })}><Maximize className="size-4" /></button></div>;
}
function MoreMenu({ onKeys }: { onKeys: () => void }) {
  const [open, setOpen] = useState(false), router = useRouter(), box = useRef<HTMLDivElement>(null), file = useRef<HTMLInputElement>(null), st = () => useEditor.getState();
  useEffect(() => { if (!open) return; const off = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false); }; addEventListener("pointerdown", off); addEventListener("keydown", off); return () => { removeEventListener("pointerdown", off); removeEventListener("keydown", off); }; }, [open]);
  const item = "flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-raised", act = (f: () => unknown) => () => { setOpen(false); void f(); };
  return (
    <div ref={box} className="relative"><button className="btn btn-quiet btn-icon" aria-label="More" aria-expanded={open} onClick={() => setOpen(!open)}><Menu className="size-4" /></button>
      <input ref={file} type="file" accept=".json,application/json" className="hidden" aria-label="Import file" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; try { const d = JSON.parse(await f.text()) as { name?: string; graph?: Graph }; if (!d.graph) throw new Error(); const w = await api<{ id: string }>("/api/workflows", { body: { name: d.name, graph: d.graph } }); router.push(`/w/${w.id}`); } catch { toast.bad("This is not a Nodeloft workflow file."); } }} />
      {open && <div className="absolute left-0 top-10 z-50 w-56 rounded-xl border bg-surface p-1.5 shadow-pop">
        <button className={item} onClick={act(() => { const s = st(); s.change([{ do: "move", to: tidy(s.graph) }]); })}><Wand2 className="size-4 text-dim" />Tidy layout</button>
        <button className={item} onClick={act(async () => { await st().flush(); try { const w = await api<{ id: string }>(`/api/workflows/${st().id}`, { method: "PATCH", body: { copy: true } }); router.push(`/w/${w.id}`); } catch (e) { showError(e); } })}><Copy className="size-4 text-dim" />Make a copy</button>
        <button className={item} onClick={act(() => { const s = st(), a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify({ nodeloft: 1, name: s.name, graph: s.graph }, null, 2)], { type: "application/json" })); a.download = `${s.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "workflow"}.json`; a.click(); URL.revokeObjectURL(a.href); })}><Download className="size-4 text-dim" />Export file</button>
        <button className={item} onClick={() => { file.current?.click(); setOpen(false); }}><Upload className="size-4 text-dim" />Import file</button>
        <button className={item} onClick={act(onKeys)}><Keyboard className="size-4 text-dim" />Keyboard shortcuts</button><div className="my-1 border-t" />
        <button className={`${item} text-bad`} onClick={act(async () => { if (!confirm("Delete this workflow, its versions and its app? This cannot be undone.")) return; try { await api(`/api/workflows/${st().id}`, { method: "DELETE" }); router.push("/workflows"); } catch (e) { showError(e); } })}><Trash2 className="size-4" />Delete workflow</button></div>}
    </div>
  );
}

export interface EditorProps { workflow: { id: string; name: string; graph: Graph; rev: number; results: Record<string, NodeOutcome> }; guest: boolean; prompt?: string }
export function Editor({ workflow, guest, prompt }: EditorProps) {
  const [ready, setReady] = useState(false), asked = useRef(false);
  useEffect(() => { useEditor.getState().open({ ...workflow, panel: !workflow.graph.nodes.length || prompt ? "agent" : undefined }); setReady(true); if (prompt && !asked.current) { asked.current = true; history.replaceState(null, "", `/w/${workflow.id}`); void useEditor.getState().ask(prompt); } const s = useEditor.getState; const leave = (e: BeforeUnloadEvent) => { if (s().save !== "saved") { void s().flush(); e.preventDefault(); } }; addEventListener("beforeunload", leave); return () => { removeEventListener("beforeunload", leave); void s().flush(); }; }, [workflow, prompt]);
  if (!ready) return <div className="grid h-dvh place-items-center"><Spinner className="size-6" /></div>;
  return <ReactFlowProvider><Shell guest={guest} /></ReactFlowProvider>;
}

function Shell({ guest }: { guest: boolean }) {
  const { name, panel, draft, agentBusy } = useEditor(useShallow((s) => ({ name: s.name, panel: s.panel, draft: s.draft, agentBusy: s.agentBusy }))), canUndo = useEditor((s) => s.past.length > 0 && !s.draft), canRedo = useEditor((s) => s.future.length > 0 && !s.draft), run = useEditor((s) => s.run), busy = run?.status === "running" || run?.status === "waiting", picked = useEditor((s) => s.selection.length), waiting = useEditor((s) => (s.run?.status === "waiting" ? Object.entries(s.run.status_).find(([, v]) => v === "waiting")?.[0] : undefined));
  const { rename, undo, redo, start, stop, setPanel, setAdding, select, keepDraft, dropDraft } = useEditor.getState(), [compare, setCompare] = useState<string | null>(null), [publish, setPublish] = useState(false), [keys, setKeys] = useState(false), flow = useReactFlow();
  const done = run ? Object.values(run.status_).filter((s) => !["queued", "running", "waiting"].includes(s)).length : 0, all = run ? Object.keys(run.status_).length : 0;
  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="flex h-13 shrink-0 items-center gap-1.5 border-b bg-surface px-2 sm:px-3">
        <Link href="/home" aria-label="Back to home" className="btn btn-quiet btn-icon"><Mark size={22} className="text-fg" /></Link><MoreMenu onKeys={() => setKeys(true)} />
        <input aria-label="Workflow name" className="min-w-0 max-w-64 flex-1 truncate rounded-md bg-transparent px-2 py-1 text-sm font-semibold outline-none hover:bg-raised focus:bg-raised sm:flex-initial sm:field-sizing-content" value={name} maxLength={120} onChange={(e) => rename(e.target.value)} /><SaveState />
        <div className="ml-auto flex items-center gap-1.5">
          <button className="btn btn-quiet btn-icon hidden sm:inline-flex" aria-label="Undo" title="Undo (⌘Z)" disabled={!canUndo} onClick={undo}><Undo2 className="size-4" /></button><button className="btn btn-quiet btn-icon hidden sm:inline-flex" aria-label="Redo" title="Redo (⇧⌘Z)" disabled={!canRedo} onClick={redo}><Redo2 className="size-4" /></button>
          <button className="btn btn-sm hidden md:inline-flex" onClick={() => setPublish(true)}><Send className="size-3.5" />Publish</button>
          {busy ? <button className="btn btn-sm" onClick={() => void stop()}><Square className="size-3 fill-current" />Stop <span className="tabular-nums text-dim">{done}/{all}</span></button> : <button className="btn btn-main btn-sm" title="Run (⌘Enter)" onClick={() => void start(picked > 1 ? useEditor.getState().selection : undefined)}><Play className="size-3.5 fill-current" />{picked > 1 ? `Run ${picked}` : "Run"}</button>}
          <button className="btn btn-quiet btn-icon md:hidden" aria-label="Open panel" onClick={() => setPanel(panel ? null : "agent")}><PanelRight className="size-4" /></button>
        </div>
      </header>
      <div className="relative flex min-h-0 flex-1">
        <main className="relative min-w-0 flex-1" aria-label="Canvas"><Canvas /><Zoom />
          <button className="btn absolute left-4 top-4 z-10 shadow-pop" disabled={Boolean(draft)} onClick={() => setAdding(flow.screenToFlowPosition({ x: innerWidth / 3, y: innerHeight / 3 }))}><Plus className="size-4" />Add node</button>
          {waiting && <button className="btn absolute left-1/2 top-4 z-10 -translate-x-1/2 border-warn shadow-pop" onClick={() => { select([waiting]); void flow.fitView({ nodes: [{ id: waiting }], padding: 120, maxZoom: 1, duration: 300 }); }}>Waiting for your answer</button>}
          {draft && !agentBusy && panel !== "agent" && panel !== "versions" && <div className="absolute left-1/2 top-4 z-10 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-violet bg-surface p-2 pl-4 text-sm shadow-pop">{draft.label}<button className="btn btn-main btn-sm" onClick={keepDraft}>Accept</button><button className="btn btn-sm" onClick={dropDraft}>Discard</button></div>}
        </main>
        <nav aria-label="Panels" className="hidden w-14 shrink-0 flex-col items-center gap-1 border-l bg-surface py-2 md:order-last md:flex">{TABS.map((t) => <button key={t.id} aria-pressed={panel === t.id} onClick={() => setPanel(panel === t.id ? null : t.id)} className={`flex w-12 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10.5px] ${panel === t.id ? "bg-raised text-fg" : "text-dim hover:text-fg"}`}><t.icon className="size-4" />{t.label}</button>)}</nav>
        {panel && <aside aria-label={TABS.find((t) => t.id === panel)?.label} className="absolute inset-0 z-20 flex flex-col border-l bg-surface md:static md:w-[340px] md:shrink-0">
          <div className="flex shrink-0 gap-1 border-b p-2 md:hidden">{TABS.map((t) => <button key={t.id} onClick={() => setPanel(t.id)} className={`flex-1 rounded-md py-1.5 text-xs ${panel === t.id ? "bg-raised font-medium" : "text-dim"}`}>{t.label}</button>)}<button className="btn btn-sm" onClick={() => setPanel(null)}>Close</button></div>
          <div className="min-h-0 flex-1 overflow-y-auto">{panel === "agent" ? <AgentPanel /> : panel === "node" ? <NodePanel onCompare={setCompare} /> : panel === "runs" ? <RunsPanel /> : <VersionsPanel />}</div></aside>}
      </div>
      <AddMenu />{compare && <Compare id={compare} onClose={() => setCompare(null)} />}{publish && <Publish guest={guest} onClose={() => setPublish(false)} />}
      <Dialog open={keys} onClose={() => setKeys(false)} title="Keyboard shortcuts"><dl className="divide-y">{KEYS.map(([a, b]) => <div key={a} className="flex items-center justify-between py-2.5 text-sm"><dt>{a}</dt><dd><Kbd>{b}</Kbd></dd></div>)}</dl></Dialog>
    </div>
  );
}
