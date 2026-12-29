"use client";
import "@xyflow/react/style.css";
import { Background, BackgroundVariant, type Connection, ConnectionLineType, type Edge, MiniMap, ReactFlow, SelectionMode, useReactFlow } from "@xyflow/react";
import { Plus } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";
import type { Command } from "@/engine/commands";
import { wireProblem } from "@/engine/graph";
import type { GraphEdge, GraphNode } from "@/engine/types";
import { newId } from "@/lib/id";
import { getDef } from "@/nodes/defs";
import { showError, toast, uploadFile, type FileValue } from "@/ui/client";
import { FrameNode, NoteNode, StepNode } from "./node-card";
import { useEditor } from "./store";
import { Wire } from "./wire";

const nodeTypes = { step: StepNode, note: NoteNode, frame: FrameNode }, edgeTypes = { wire: Wire };
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
const CLIP = "nodeloft/nodes:";

export function Canvas() {
  const nodes = useEditor((s) => s.rfNodes), edges = useEditor((s) => s.rfEdges), locked = useEditor((s) => s.readOnly || Boolean(s.draft)), empty = useEditor((s) => !(s.draft?.graph ?? s.graph).nodes.length), id = useEditor((s) => s.id), draft = useEditor((s) => s.draft);
  const { onNodes, onEdges, dragDone, change, select, setAdding } = useEditor.getState();
  const flow = useReactFlow(), box = useRef<HTMLDivElement>(null), mouse = useRef({ x: 0, y: 0 });
  const fit = useCallback((ms = 250) => void flow.fitView({ padding: 60, maxZoom: 1, duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms }), [flow]);
  useEffect(() => { const t = setTimeout(() => fit(0), 60); return () => clearTimeout(t); }, [id, fit]);
  // Bring new preview nodes into view as the agent adds them.
  const size = draft?.graph.nodes.length ?? 0;
  useEffect(() => { if (size) { const t = setTimeout(() => fit(), 80); return () => clearTimeout(t); } }, [size, fit]);

  const centre = useCallback(() => { const r = box.current!.getBoundingClientRect(); return flow.screenToFlowPosition({ x: r.x + r.width / 2 - 150, y: r.y + r.height / 3 }); }, [flow]);
  const placeFile = useCallback(async (file: File, at: { x: number; y: number }) => {
    const kind = file.type.split("/")[0];
    if (!["image", "video", "audio"].includes(kind!)) { toast.bad("This file type is not supported here."); return; }
    try { toast.info(`Uploading ${file.name || "file"}`); const v = await uploadFile(file), nid = `${kind}-${newId(5)}`; if (change([{ do: "add", id: nid, type: `input.${v.t}`, params: { asset: v }, x: Math.round(at.x), y: Math.round(at.y) }])) select([nid]); } catch (e) { showError(e); }
  }, [change, select]);

  useEffect(() => {
    const s = () => useEditor.getState();
    const copy = () => { const { graph, selection } = s(), n = graph.nodes.filter((x) => selection.includes(x.id)); return n.length ? CLIP + JSON.stringify({ nodes: n, edges: graph.edges.filter((e) => selection.includes(e.from) && selection.includes(e.to)) }) : null; };
    const insert = (raw: string, shift: { x: number; y: number } | "mouse") => {
      const c = JSON.parse(raw.slice(CLIP.length)) as { nodes: GraphNode[]; edges: GraphEdge[] }, ids = new Map(c.nodes.map((n) => [n.id, `${n.type.split(".").pop()}-${newId(5)}`])), left = Math.min(...c.nodes.map((n) => n.x)), top = Math.min(...c.nodes.map((n) => n.y));
      const at = shift === "mouse" ? { x: mouse.current.x - left, y: mouse.current.y - top } : shift;
      const list: Command[] = [...c.nodes.map((n): Command => ({ do: "add", id: ids.get(n.id)!, type: n.type, title: n.title, params: n.params, x: Math.round(n.x + at.x), y: Math.round(n.y + at.y), w: n.w, h: n.h })), ...c.edges.map((e): Command => ({ do: "connect", from: ids.get(e.from)!, fromPort: e.fromPort, to: ids.get(e.to)!, toPort: e.toPort }))];
      if (change(list)) select([...ids.values()]);
    };
    const key = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey, st = s();
      if (mod && e.key === "Enter") { e.preventDefault(); void st.start(); return; }
      if (mod && e.key.toLowerCase() === "k") { e.preventDefault(); if (!st.draft) setAdding(centre()); return; }
      if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); void st.flush(); return; }
      if (typing(e.target) || document.querySelector("dialog[open]")) return;
      const k = e.key.toLowerCase();
      if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) st.redo(); else st.undo(); }
      else if (mod && k === "y") { e.preventDefault(); st.redo(); }
      else if (mod && k === "a") { e.preventDefault(); select(st.graph.nodes.map((n) => n.id)); }
      else if (mod && k === "d") { e.preventDefault(); const c = copy(); if (c && !st.draft) insert(c, { x: 40, y: 40 }); }
      else if (e.key === "/" && !st.draft) { e.preventDefault(); setAdding(centre()); }
      else if (!mod && k === "f") fit();
      else if (e.key === "Escape") select([]);
      else if ((e.key === "Delete" || e.key === "Backspace") && !st.draft && !st.readOnly) { const wires = st.rfEdges.filter((x) => x.selected).map((x) => x.id); if (st.selection.length || wires.length) { e.preventDefault(); change([...(wires.length ? [{ do: "disconnect" as const, ids: wires }] : []), ...(st.selection.length ? [{ do: "remove" as const, ids: st.selection }] : [])]); } }
    };
    const onCopy = (e: ClipboardEvent) => { if (typing(e.target) || String(getSelection())) return; const c = copy(); if (c) { e.preventDefault(); e.clipboardData?.setData("text/plain", c); if (e.type === "cut" && !s().draft) change([{ do: "remove", ids: s().selection }]); } };
    const onPaste = (e: ClipboardEvent) => {
      if (typing(e.target) || s().draft || s().readOnly) return;
      const file = e.clipboardData?.files[0], t = e.clipboardData?.getData("text/plain") ?? "";
      if (file) { e.preventDefault(); void placeFile(file, mouse.current); return; }
      if (t.startsWith(CLIP)) { e.preventDefault(); try { insert(t, "mouse"); } catch { toast.bad("These nodes could not be pasted."); } return; }
      if (t.trim()) { e.preventDefault(); const web = /^https?:\/\/\S+$/.test(t.trim()), nid = `text-${newId(5)}`; if (change([{ do: "add", id: nid, type: web ? "input.web" : "input.text", params: web ? { url: t.trim() } : { text: t.slice(0, 20000) }, x: Math.round(mouse.current.x), y: Math.round(mouse.current.y) }])) select([nid]); }
    };
    addEventListener("keydown", key); addEventListener("copy", onCopy); addEventListener("cut", onCopy); addEventListener("paste", onPaste);
    return () => { removeEventListener("keydown", key); removeEventListener("copy", onCopy); removeEventListener("cut", onCopy); removeEventListener("paste", onPaste); };
  }, [centre, change, fit, placeFile, select, setAdding]);

  const wireOf = (c: Connection | Edge) => ({ from: c.source, fromPort: c.sourceHandle ?? "", to: c.target, toPort: c.targetHandle ?? "" });
  return (
    <div ref={box} className="relative size-full" onPointerMove={(e) => { mouse.current = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }); }}
      onDoubleClick={(e) => { if (!locked && (e.target as HTMLElement).classList.contains("react-flow__pane")) setAdding(flow.screenToFlowPosition({ x: e.clientX, y: e.clientY })); }}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; }}
      onDrop={(e) => {
        e.preventDefault(); if (locked) return;
        const at = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }), type = e.dataTransfer.getData("nodeloft/type"), asset = e.dataTransfer.getData("nodeloft/asset");
        if (asset) { const v = JSON.parse(asset) as FileValue; change([{ do: "add", id: `${v.t}-${newId(5)}`, type: `input.${v.t}`, params: { asset: v }, x: Math.round(at.x), y: Math.round(at.y) }]); }
        else if (type && getDef(type)) change([{ do: "add", id: `${type.split(".").pop()}-${newId(5)}`, type, x: Math.round(at.x), y: Math.round(at.y) }]);
        else [...e.dataTransfer.files].forEach((f, i) => void placeFile(f, { x: at.x + i * 40, y: at.y + i * 40 }));
      }}>
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={onNodes} onEdgesChange={onEdges} onNodeDragStop={dragDone} onSelectionDragStop={dragDone}
        onConnect={(c) => { const w = wireOf(c), to = useEditor.getState().byId[w.to], port = to && getDef(to.type)?.inputs.find((p) => p.id === w.toPort), old = port && !port.multiple ? useEditor.getState().graph.edges.filter((e) => e.to === w.to && e.toPort === w.toPort).map((e) => e.id) : []; change([...(old.length ? [{ do: "disconnect" as const, ids: old }] : []), { do: "connect", ...w }]); }}
        isValidConnection={(c) => !wireProblem(useEditor.getState().graph, wireOf(c))}
        onConnectEnd={(e, c) => {
          if (c.isValid || locked || !c.fromHandle || !c.fromNode) return;
          if (c.toNode && c.toHandle) { const src = c.fromHandle.type === "source", why = wireProblem(useEditor.getState().graph, src ? { from: c.fromNode.id, fromPort: c.fromHandle.id ?? "", to: c.toNode.id, toPort: c.toHandle.id ?? "" } : { from: c.toNode.id, fromPort: c.toHandle.id ?? "", to: c.fromNode.id, toPort: c.fromHandle.id ?? "" }); if (why) toast.bad(why); return; }
          if (c.toNode) return;
          const p = "changedTouches" in e ? e.changedTouches[0]! : e;
          setAdding({ ...flow.screenToFlowPosition({ x: p.clientX, y: p.clientY - 60 }), from: { node: c.fromNode.id, port: c.fromHandle.id ?? "", side: c.fromHandle.type } });
        }}
        nodesDraggable={!locked} nodesConnectable={!locked} deleteKeyCode={null} zoomOnDoubleClick={false} minZoom={0.1} maxZoom={2} panOnScroll selectionOnDrag={false} selectionMode={SelectionMode.Partial} multiSelectionKeyCode={["Shift", "Meta", "Control"]} connectionLineType={ConnectionLineType.Bezier} connectionLineStyle={{ stroke: "var(--brand)", strokeWidth: 2 }} connectionRadius={28} onlyRenderVisibleElements={nodes.length > 60} proOptions={{ hideAttribution: false }} elevateNodesOnSelect className="bg-bg!">
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.4} color="var(--dots)" bgColor="var(--bg)" />
        {nodes.length > 8 && <MiniMap pannable zoomable position="bottom-right" className="hidden! overflow-hidden rounded-lg border md:block!" bgColor="var(--surface)" maskColor="color-mix(in srgb, var(--bg) 70%, transparent)" nodeColor="var(--line-strong)" nodeBorderRadius={12} style={{ width: 150, height: 100 }} />}
      </ReactFlow>
      {empty && !locked && <div className="pointer-events-none absolute inset-0 grid place-items-center p-6 text-center"><div><p className="text-lg font-semibold tracking-tight">An empty canvas</p><p className="mt-1 max-w-sm text-dim">Describe what you want in the agent panel, or press <b className="text-fg">/</b> to add your first node.</p><button className="btn pointer-events-auto mt-4" onClick={() => setAdding(centre())}><Plus className="size-4" />Add a node</button></div></div>}
    </div>
  );
}
