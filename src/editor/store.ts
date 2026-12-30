"use client";
import type { Edge, EdgeChangeset, Node, NodeChangeset } from "@xyflow/react";
import { create } from "zustand";
import type { AgentEvent, AgentMessage, AgentMode } from "@/agent/types";
import { applyAll, applyPatch, diffGraphs, isEmptyPatch, type Command } from "@/engine/commands";
import { checkGraph, type Issue } from "@/engine/graph";
import type { Graph, GraphNode, NodeOutcome, NodeStatus, RunEvent, RunStatus } from "@/engine/types";
import { getDef } from "@/nodes/defs";
import type { RunView } from "@/server/runs";
import { api, ApiError, readLines, showError, toast } from "@/ui/client";

export type Panel = "agent" | "node" | "runs" | "versions";
export interface LiveRun { id: string; status: RunStatus; status_: Record<string, NodeStatus>; startedAt: number }
interface Draft { graph: Graph; commands: Command[]; from: "agent" | "version"; label: string }

export interface EditorState {
  id: string; name: string; graph: Graph; byId: Record<string, GraphNode>; rfNodes: Node[]; rfEdges: Edge[];
  past: Graph[]; future: Graph[]; selection: string[];
  results: Record<string, NodeOutcome>; live: Record<string, Record<number, string>>; run: LiveRun | null; runs: RunView[] | null;
  save: "saved" | "saving" | "waiting" | "offline"; panel: Panel | null; draft: Draft | null; issues: Issue[]; readOnly: boolean;
  adding: { x: number; y: number; from?: { node: string; port: string; side: "source" | "target" } } | null;
  chat: AgentMessage[]; agentBusy: boolean; agentSteps: string[]; agentText: string; mode: AgentMode;
  open: (w: { id: string; name: string; graph: Graph; rev: number; results: Record<string, NodeOutcome>; panel?: Panel }) => void;
  /** Applies commands as one undo step. `merge` joins it with the last step when the key matches, for typing. */
  change: (commands: Command[], merge?: string) => boolean;
  undo: () => void; redo: () => void; rename: (name: string) => void;
  onNodes: (c: NodeChangeset<Node>) => void; onEdges: (c: EdgeChangeset<Edge>) => void; dragDone: () => void; select: (ids: string[]) => void;
  setPanel: (p: Panel | null) => void; setAdding: (a: EditorState["adding"]) => void; setMode: (m: AgentMode) => void;
  start: (targets?: string[], source?: "editor" | "agent") => Promise<void>; stop: () => Promise<void>; approve: (node: string, ok: boolean) => Promise<void>; loadRuns: () => Promise<void>; showRun: (r: RunView) => void;
  ask: (message: string) => Promise<void>; stopAgent: () => void; keepDraft: () => void; dropDraft: () => void; preview: (graph: Graph, label: string) => void; loadChat: () => Promise<void>;
  flush: () => Promise<void>;
}

const index = (g: Graph) => Object.fromEntries(g.nodes.map((n) => [n.id, n]));

/** Builds what the canvas library draws, keeping measured sizes so nothing flickers. */
function draw(g: Graph, old: Node[], selection: string[], ghost?: { added: Set<string>; changed: Set<string>; gone: Set<string>; edges: Set<string> }): { rfNodes: Node[]; rfEdges: Edge[] } {
  const was = new Map(old.map((n) => [n.id, n])), picked = new Set(selection);
  return {
    rfNodes: g.nodes.map((n) => {
      const o = was.get(n.id), selected = picked.has(n.id), mark = ghost ? (ghost.added.has(n.id) ? "added" : ghost.changed.has(n.id) ? "changed" : ghost.gone.has(n.id) ? "gone" : undefined) : undefined;
      if (o && o.position.x === n.x && o.position.y === n.y && o.selected === selected && o.data.mark === mark && o.width === n.w && o.height === n.h) return o;
      return { ...o, id: n.id, type: n.type === "frame" ? "frame" : n.type === "note" ? "note" : "step", position: { x: n.x, y: n.y }, selected, data: { mark }, ...(n.type === "frame" ? { width: n.w ?? 640, height: n.h ?? 420, zIndex: -1 } : n.w ? { width: n.w } : {}) } as Node;
    }),
    rfEdges: g.edges.map((e) => ({ id: e.id, source: e.from, sourceHandle: e.fromPort, target: e.to, targetHandle: e.toPort, type: "wire", data: { mark: ghost?.edges.has(e.id) ? "added" : undefined } })),
  };
}
function ghostOf(a: Graph, b: Graph) {
  const d = diffGraphs(a, b), had = new Set(a.nodes.map((n) => n.id));
  return { added: new Set(d.nodes.filter((n) => !had.has(n.id)).map((n) => n.id)), changed: new Set(d.nodes.filter((n) => had.has(n.id)).map((n) => n.id)), gone: new Set<string>(), edges: new Set(d.edges.map((e) => e.id)) };
}

let saved: Graph = { nodes: [], edges: [] }, rev = 0, timer: ReturnType<typeof setTimeout> | undefined, saving: Promise<void> | null = null, mergeKey = "", streamStop: AbortController | null = null, agentStop: AbortController | null = null;
const draftKey = (id: string) => `nodeloft:unsaved:${id}`;

export const useEditor = create<EditorState>((set, get) => {
  /** Every graph change goes through here. */
  const put = (graph: Graph, extra: Partial<EditorState> = {}) => {
    const s = get(), ids = new Set(graph.nodes.map((n) => n.id)), selection = (extra.selection ?? s.selection).filter((i) => ids.has(i));
    set({ graph, byId: index(graph), selection, ...draw(graph, s.rfNodes, selection), issues: graph.nodes.length ? checkGraph(graph) : [], ...extra, ...(extra.selection && { selection }) });
    later();
  };
  const later = () => {
    clearTimeout(timer);
    const s = get();
    if (s.readOnly) return;
    if (isEmptyPatch(diffGraphs(saved, s.graph))) { set({ save: "saved" }); return; }
    set({ save: "waiting" });
    // Kept in the browser until the server confirms, so a crash or lost connection loses nothing.
    try { localStorage.setItem(draftKey(s.id), JSON.stringify({ base: saved, graph: s.graph })); } catch { /* storage is full or blocked */ }
    timer = setTimeout(() => void s.flush(), 700);
  };
  const apply = (e: RunEvent) => {
    const s = get();
    if (!s.run) return;
    if (e.type === "delta") set({ live: { ...s.live, [e.node]: { ...s.live[e.node], [e.item]: (s.live[e.node]?.[e.item] ?? "") + e.text } } });
    else if (e.type === "node") {
      const live = { ...s.live };
      if (e.outcome) delete live[e.node];
      set({ run: { ...s.run, status: e.status === "waiting" ? "waiting" : s.run.status === "waiting" && e.status !== "queued" ? "running" : s.run.status, status_: { ...s.run.status_, [e.node]: e.status } }, live, ...(e.outcome && { results: { ...s.results, [e.node]: e.outcome } }) });
    } else if (e.status !== "waiting") finish(e.status);
  };
  const finish = (status: RunStatus) => {
    const s = get();
    if (!s.run || s.run.status === "done") return;
    set({ run: { ...s.run, status }, live: {} });
    void get().loadRuns();
    if (status === "failed" || status === "partial") { const [id] = Object.entries(s.run.status_).find(([, v]) => v === "failed") ?? []; toast.bad(status === "partial" ? "Finished, but one part failed." : "The run failed.", id ? get().results[id]?.error : undefined, id ? { label: "Show", run: () => { get().select([id]); set({ panel: "node" }); } } : undefined); }
  };
  /** Follows a run and reconnects where it left off when the connection drops. */
  const follow = async (id: string) => {
    streamStop?.abort();
    const stop = (streamStop = new AbortController());
    let seen = 0;
    for (let tries = 0; tries < 8 && !stop.signal.aborted; tries++) {
      try {
        const res = await fetch(`/api/runs/${id}/stream?from=${seen}`, { signal: AbortSignal.any([stop.signal, AbortSignal.timeout(290_000)]) });
        if (!res.ok) throw new Error(String(res.status));
        for await (const e of readLines<RunEvent>(res)) { seen++; tries = 0; apply(e); if (e.type === "run" && e.status !== "waiting") return; }
        const now = await api<RunView>(`/api/runs/${id}`);
        if (now.endedAt) { set((s) => ({ results: { ...s.results, ...now.results } })); finish(now.status); return; }
      } catch (e) { if (stop.signal.aborted) return; if (tries === 7) { showError(e); finish("failed"); } }
      await new Promise((r) => setTimeout(r, Math.min(4000, 300 * 2 ** tries)));
    }
  };

  return {
    id: "", name: "", graph: { nodes: [], edges: [] }, byId: {}, rfNodes: [], rfEdges: [], past: [], future: [], selection: [], results: {}, live: {}, run: null, runs: null,
    save: "saved", panel: null, draft: null, issues: [], readOnly: false, adding: null, chat: [], agentBusy: false, agentSteps: [], agentText: "", mode: "plan",

    open: (w) => {
      streamStop?.abort(); agentStop?.abort(); clearTimeout(timer); mergeKey = "";
      saved = w.graph; rev = w.rev;
      let graph = w.graph;
      try { const kept = JSON.parse(localStorage.getItem(draftKey(w.id)) ?? "null") as { base: Graph; graph: Graph } | null; if (kept) { const p = diffGraphs(kept.base, kept.graph); if (!isEmptyPatch(p)) { graph = applyPatch(w.graph, p); toast.info("Your unsaved changes were recovered."); } } } catch { /* unreadable draft */ }
      set({ id: w.id, name: w.name, graph, byId: index(graph), ...draw(graph, [], []), past: [], future: [], selection: [], results: w.results, live: {}, run: null, runs: null, save: "saved", panel: w.panel ?? null, draft: null, adding: null, chat: [], agentBusy: false, agentSteps: [], agentText: "", issues: graph.nodes.length ? checkGraph(graph) : [] });
      if (graph !== w.graph) later();
      void get().loadRuns().then(() => { const r = get().runs?.[0]; if (r && !r.endedAt) { set({ run: { id: r.id, status: r.status, startedAt: Date.parse(r.startedAt), status_: Object.fromEntries(r.nodes.map((n) => [n.id, r.results[n.id]?.status ?? "queued"])) } }); void follow(r.id); } });
    },
    change: (commands, merge) => {
      const s = get();
      try {
        const next = applyAll(s.graph, commands);
        if (next === s.graph) return true;
        const join = Boolean(merge) && merge === mergeKey;
        mergeKey = merge ?? "";
        put(next, { past: join ? s.past : [...s.past.slice(-99), s.graph], future: [] });
        return true;
      } catch (e) { toast.bad(e instanceof Error ? e.message : "That change is not possible."); return false; }
    },
    undo: () => { const s = get(), g = s.past.at(-1); mergeKey = ""; if (g && !s.draft) put(g, { past: s.past.slice(0, -1), future: [s.graph, ...s.future] }); },
    redo: () => { const s = get(), g = s.future[0]; mergeKey = ""; if (g && !s.draft) put(g, { future: s.future.slice(1), past: [...s.past, s.graph] }); },
    rename: (name) => { set({ name }); clearTimeout(renameTimer); renameTimer = setTimeout(() => { if (name.trim()) void api(`/api/workflows/${get().id}`, { method: "PATCH", body: { name: name.trim() } }).catch(showError); }, 600); },

    onNodes: (c) => {
      const s = get(), rfNodes = c.applyTo(s.rfNodes) as Node[], selection = rfNodes.filter((n) => n.selected).map((n) => n.id), same = selection.length === s.selection.length && selection.every((x, i) => x === s.selection[i]);
      set({ rfNodes, ...(!same && { selection, panel: selection.length === 1 && !s.draft && s.panel !== "agent" ? "node" : s.panel === "node" && !selection.length ? null : s.panel }) });
    },
    onEdges: (c) => set((s) => ({ rfEdges: c.applyTo(s.rfEdges) as Edge[] })),
    dragDone: () => { const s = get(); if (!s.draft) s.change([{ do: "move", to: s.rfNodes.map((n) => ({ id: n.id, x: Math.round(n.position.x), y: Math.round(n.position.y) })) }]); },
    select: (ids) => set((s) => ({ selection: ids, rfNodes: s.rfNodes.map((n) => (Boolean(n.selected) === ids.includes(n.id) ? n : { ...n, selected: ids.includes(n.id) })) })),
    setPanel: (panel) => set({ panel }), setAdding: (adding) => set({ adding }), setMode: (mode) => set({ mode }),

    start: async (targets, source = "editor") => {
      const s = get();
      if (s.draft) { toast.info("Accept or discard the preview first."); return; }
      if (s.run && !["done", "partial", "failed", "cancelled"].includes(s.run.status)) { toast.info("A run is already in progress."); return; }
      const scope = new Set(targets), problem = s.issues.find((i) => i.level === "error" && (!targets || (i.node && scope.has(i.node))));
      if (problem) { toast.bad(problem.message); if (problem.node) { s.select([problem.node]); set({ panel: "node" }); } return; }
      set({ run: { id: "", status: "running", status_: Object.fromEntries((targets ?? s.graph.nodes.filter((n) => !getDef(n.type)?.decorative).map((n) => n.id)).map((i) => [i, "queued"])), startedAt: Date.now() }, live: {} });
      try {
        const r = await api<RunView>("/api/runs", { body: { workflow: s.id, graph: s.graph, targets, source }, retry: true });
        const status_ = Object.fromEntries(r.nodes.map((n) => [n.id, r.results[n.id]?.status ?? "queued"])) as Record<string, NodeStatus>;
        set((x) => ({ run: { id: r.id, status: r.endedAt ? "running" : r.status, status_, startedAt: Date.parse(r.startedAt) }, results: { ...x.results, ...r.results } }));
        if (r.endedAt) { finish(r.status); if (r.status === "done") toast.ok(r.nodes.some((n) => r.results[n.id]?.status === "cached") ? "Nothing changed, so saved results were used." : "Done."); } else await follow(r.id);
      } catch (e) {
        set({ run: null });
        const issue = e instanceof ApiError ? (e.data?.issues as Issue[] | undefined)?.[0] : undefined;
        if (issue?.node) s.select([issue.node]);
        showError(e);
      }
    },
    stop: async () => {
      const r = get().run;
      if (!r?.id) return;
      streamStop?.abort();
      try { const v = await api<RunView>(`/api/runs/${r.id}`, { method: "DELETE" }); set((s) => ({ live: {}, run: { ...r, status: v.status, status_: Object.fromEntries(v.nodes.map((n) => [n.id, v.results[n.id]?.status ?? "cancelled"])) }, results: { ...s.results, ...Object.fromEntries(Object.entries(v.results).filter(([, o]) => o.status !== "cancelled")) } })); toast.info("Stopped."); void get().loadRuns(); } catch (e) { showError(e); }
    },
    approve: async (node, ok) => { const r = get().run; if (r) await api(`/api/runs/${r.id}`, { body: { approve: node, ok } }).catch(showError); },
    loadRuns: async () => { const id = get().id, runs = await api<RunView[]>(`/api/runs?workflow=${id}`).catch(() => null); if (runs && get().id === id) set({ runs }); },
    showRun: (r) => set((s) => ({ results: { ...s.results, ...r.results }, run: { id: r.id, status: r.status, startedAt: Date.parse(r.startedAt), status_: Object.fromEntries(r.nodes.map((n) => [n.id, r.results[n.id]?.status ?? "cancelled"])) } })),

    loadChat: async () => { const id = get().id, chat = await api<AgentMessage[]>(`/api/agent?workflow=${id}`).catch(() => []); if (get().id === id && !get().agentBusy) set({ chat }); },
    ask: async (message) => {
      const s = get();
      if (s.agentBusy) return;
      const base = s.draft?.from === "agent" ? s.draft.graph : s.graph, id = s.id;
      agentStop = new AbortController();
      set({ agentBusy: true, agentSteps: [], agentText: "", panel: "agent", chat: [...s.chat, { role: "user", text: message, at: Date.now() }] });
      let question: AgentMessage["ask"], run = false, changed = 0, problem = "";
      try {
        await s.flush();
        const res = await fetch("/api/agent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ workflow: id, message, mode: s.mode, graph: base, selection: s.selection }), signal: agentStop.signal });
        if (!res.ok) { const d = await res.json().catch(() => ({})); throw new ApiError(d.error ?? "The agent did not answer.", res.status, d.hint, d); }
        for await (const e of readLines<AgentEvent>(res)) {
          if (get().id !== id) return;
          if (e.type === "text") set((x) => ({ agentText: x.agentText + e.text }));
          else if (e.type === "step") set((x) => ({ agentSteps: [...x.agentSteps, e.label] }));
          else if (e.type === "ask") question = { question: e.question, options: e.options };
          else if (e.type === "run") run = true;
          else if (e.type === "error") throw new ApiError(e.error, 500, e.hint, { needsKey: e.needsKey });
          else if (e.type === "commands") {
            changed += e.commands.filter((c) => c.do !== "move").length;
            set((x) => { const d = x.draft?.from === "agent" ? x.draft : { graph: x.graph, commands: [], from: "agent" as const, label: "Agent preview" }, graph = applyAll(d.graph, e.commands); return { draft: { ...d, graph, commands: [...d.commands, ...e.commands] }, ...draw(graph, x.rfNodes, [], ghostOf(x.graph, graph)), selection: [], byId: index(graph) }; });
          }
        }
        if (s.mode === "auto" && get().draft) { get().keepDraft(); if (run) void get().start(undefined, "agent"); }
      } catch (e) {
        // Kept in the conversation too, so the reason is still there after the notice fades.
        if (!agentStop.signal.aborted) { showError(e); problem = e instanceof ApiError ? [e.message, e.hint].filter(Boolean).join(" ") : "The agent did not answer. Please try again."; }
      }
      set((x) => ({ agentBusy: false, agentSteps: [], agentText: "", chat: [...x.chat, ...(x.agentText || question || changed || problem ? [{ role: "agent" as const, text: [x.agentText, problem].filter(Boolean).join("\n\n"), steps: x.agentSteps, at: Date.now(), changed, ask: question }] : [])] }));
    },
    stopAgent: () => agentStop?.abort(),
    keepDraft: () => {
      const s = get(), d = s.draft;
      if (!d) return;
      mergeKey = "";
      put(d.graph, { past: [...s.past, s.graph], future: [], draft: null, selection: [] });
      void get().flush().then(() => api(`/api/workflows/${s.id}/versions`, { body: { by: d.from === "agent" ? "agent" : "you", name: d.from === "agent" ? s.chat.findLast((m) => m.role === "user")?.text.slice(0, 80) : `Restored ${d.label}` } })).catch(() => {});
    },
    dropDraft: () => { const s = get(); set({ draft: null, byId: index(s.graph), ...draw(s.graph, s.rfNodes, []) }); },
    preview: (graph, label) => { const s = get(); set({ draft: { graph, commands: [], from: "version", label }, byId: index(graph), selection: [], ...draw(graph, s.rfNodes, [], ghostOf(s.graph, graph)) }); },

    flush: async () => {
      clearTimeout(timer);
      if (saving) await saving;
      const s = get(), target = s.graph, patch = diffGraphs(saved, target);
      if (s.readOnly || !s.id || isEmptyPatch(patch)) return;
      set({ save: "saving" });
      saving = (async () => {
        try {
          const r = await api<{ rev: number; merged?: Graph }>(`/api/workflows/${s.id}`, { method: "PATCH", body: { rev, patch } });
          if (get().id !== s.id) return;
          rev = r.rev; saved = r.merged ?? target;
          if (r.merged) { const mine = diffGraphs(target, get().graph), g = applyPatch(r.merged, mine); set((x) => ({ graph: g, byId: index(g), ...draw(g, x.rfNodes, x.selection), issues: checkGraph(g) })); toast.info("Changes from another tab were added."); }
          if (isEmptyPatch(diffGraphs(saved, get().graph))) { set({ save: "saved" }); try { localStorage.removeItem(draftKey(s.id)); } catch { /* blocked */ } } else later();
        } catch (e) {
          set({ save: "offline" });
          if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) showError(e);
          timer = setTimeout(() => void get().flush(), 5000);
        }
      })();
      await saving; saving = null;
    },
  };
});
let renameTimer: ReturnType<typeof setTimeout> | undefined;
if (typeof window !== "undefined") { window.addEventListener("online", () => void useEditor.getState().flush()); (window as unknown as { __editor: typeof useEditor }).__editor = useEditor; }
