"use client";
import { Handle, type NodeProps, NodeResizer, Position, useConnection } from "@xyflow/react";
import { Check, CircleAlert, Clock, Dices, Play, RotateCw, SkipForward, Zap } from "lucide-react";
import { memo } from "react";
import { typesFit } from "@/engine/graph";
import type { GraphNode, NodeDef, PortDef } from "@/engine/types";
import { getDef, portsOf } from "@/nodes/defs";
import { took } from "@/ui/client";
import { NodeIcon, Spinner } from "@/ui/parts";
import { Values } from "@/ui/values";
import { ParamField } from "./fields";
import { useEditor } from "./store";

/** The setting shown on the card itself. The rest live in the side panel. */
const MAIN: Record<string, string> = { "input.text": "text", "input.image": "asset", "input.video": "asset", "input.audio": "asset", "input.web": "url", "ai.text": "prompt", "ai.list": "prompt", "ai.image": "prompt", "ai.edit": "prompt", "ai.video": "prompt", "ai.agent": "goal", "logic.template": "template", "logic.approval": "question", "logic.workflow": "workflow", "image.text": "text" };

function Port({ node, port, side }: { node: GraphNode; port: PortDef; side: "in" | "out" }) {
  const wired = useEditor((s) => (s.draft?.graph ?? s.graph).edges.some((e) => (side === "in" ? e.to === node.id && e.toPort === port.id : e.from === node.id && e.fromPort === port.id)));
  // While a wire is being dragged, ports that fit stay bright and the rest fade.
  const fit = useConnection((c) => {
    if (!c.inProgress || !c.fromHandle) return null;
    const isTarget = side === "in", fromSource = c.fromHandle.type === "source";
    if (isTarget !== fromSource || c.fromNode?.id === node.id) return false;
    const other = useEditor.getState().byId[c.fromHandle.nodeId ?? ""], q = other && (fromSource ? portsOf(other).outputs : portsOf(other).inputs).find((x) => x.id === c.fromHandle!.id);
    return q ? (fromSource ? typesFit(q.type, port.type) : typesFit(port.type, q.type)) : false;
  });
  const color = `var(--t-${port.type})`;
  return (
    <div className={`relative flex h-6 items-center text-xs text-dim transition-opacity ${side === "out" ? "justify-end text-right" : ""} ${fit === false ? "opacity-30" : ""}`}>
      <Handle type={side === "in" ? "target" : "source"} position={side === "in" ? Position.Left : Position.Right} id={port.id} role="img" aria-label={`${port.label}, ${port.type}`} title={`${port.label}: ${port.type}${port.required ? ", needed" : ""}${port.multiple ? ", takes several" : ""}`}
        className="port" style={{ [side === "in" ? "left" : "right"]: -14, width: 12, height: 12, background: wired ? color : "var(--surface)", border: `2px ${port.required || side === "out" || wired ? "solid" : "dashed"} ${color}`, boxShadow: fit ? `0 0 0 5px color-mix(in srgb, ${color} 30%, transparent)` : undefined }} />
      <span className="truncate">{port.label}{port.required && !wired && <span className="text-bad"> *</span>}</span>
    </div>
  );
}

function Status({ id }: { id: string }) {
  const st = useEditor((s) => s.run?.status_[id] ?? s.results[id]?.status), ms = useEditor((s) => s.results[id]?.ms), bad = useEditor((s) => s.issues.some((i) => i.level === "error" && i.node === id));
  if (st === "running") return <span className="flex items-center gap-1 text-xs text-brand-text"><Spinner className="size-3" />Running</span>;
  if (st === "queued") return <span className="flex items-center gap-1 text-xs text-faint"><Clock className="size-3" />Queued</span>;
  if (st === "waiting") return <span className="text-xs font-medium text-warn">Needs you</span>;
  if (st === "failed") return <span className="flex items-center gap-1 text-xs text-bad"><CircleAlert className="size-3" />Failed</span>;
  if (bad) return <span className="size-2 rounded-full bg-warn" title="Something is missing" />;
  if (st === "cached") return <span className="flex items-center gap-1 text-xs text-faint" title="Nothing changed, so the saved result was used"><Zap className="size-3" />Saved</span>;
  if (st === "skipped") return <span className="flex items-center gap-1 text-xs text-faint"><SkipForward className="size-3" />Skipped</span>;
  if (st === "done") return <span className="flex items-center gap-1 text-xs text-ok"><Check className="size-3" />{ms ? took(ms) : ""}</span>;
  return null;
}

function Result({ id, def }: { id: string; def: NodeDef }) {
  const outcome = useEditor((s) => s.results[id]), live = useEditor((s) => s.live[id]), st = useEditor((s) => s.run?.status_[id]), ask = useEditor((s) => s.ask), approve = useEditor((s) => s.approve);
  if (st === "waiting") return <div className="nodrag flex gap-2"><button className="btn btn-main btn-sm flex-1" onClick={() => void approve(id, true)}>Yes, continue</button><button className="btn btn-sm flex-1" onClick={() => void approve(id, false)}>No</button></div>;
  if (live) return <div className="nodrag nowheel max-h-44 overflow-y-auto whitespace-pre-wrap text-[13px] leading-relaxed">{Object.values(live).map((t, i) => <p key={i} className="mb-2">{t}<span className="ml-0.5 inline-block h-3.5 w-[2px] translate-y-0.5 animate-[blink_1s_infinite] bg-brand" /></p>)}</div>;
  if (st === "running") return <div className="space-y-2">{def.outputs[0]?.type === "image" ? <div className="skeleton h-44" /> : <><div className="skeleton h-3" /><div className="skeleton h-3 w-4/5" /></>}</div>;
  if (outcome?.status === "failed") return (
    <div className="nodrag rounded-lg bg-bad-soft p-2.5 text-[13px]"><p className="font-medium text-bad">{outcome.error}</p>{outcome.hint && <p className="mt-0.5 text-dim">{outcome.hint}</p>}
      <button className="mt-2 text-xs font-medium text-brand-text hover:underline" onClick={() => void ask(`The node "${useEditor.getState().byId[id]?.title ?? def.title}" (${id}) failed with: ${outcome.error} Find the cause and fix it.`)}>Fix with agent</button></div>
  );
  if (!outcome || def.type.startsWith("input.") && def.type !== "input.web" || def.type === "logic.approval" || !["done", "cached"].includes(outcome.status)) return null;
  const values = Object.values(outcome.outputs).flat();
  return values.length ? <div className="nowheel max-h-[180px] overflow-y-auto"><Values values={values.length > 6 ? values.slice(0, 6) : values} compact /></div> : null;
}

export const StepNode = memo(function StepNode({ id, selected, data }: NodeProps) {
  const node = useEditor((s) => s.byId[id]), def = node && getDef(node.type), start = useEditor((s) => s.start), change = useEditor((s) => s.change), st = useEditor((s) => s.run?.status_[id]), edges = useEditor((s) => (s.draft?.graph ?? s.graph).edges), busy = useEditor((s) => Boolean(s.draft) || s.readOnly || s.run?.status === "running" || s.run?.status === "waiting");
  if (!node || !def) return <div className="card p-3 text-sm text-bad">Unknown node: {node?.type}</div>;
  const { inputs, outputs: all } = portsOf(node), outputs = node.type === "output" ? [] : all, main = def.params.find((p) => p.id === MAIN[node.type]), wired = Boolean(main && edges.some((e) => e.to === id && e.toPort === main.id)), rows = Math.max(inputs.length, outputs.length), mark = data.mark as string | undefined;
  const ring = mark === "added" ? "border-violet ring-2 ring-violet/40 border-dashed" : mark === "changed" ? "border-violet" : selected ? "border-brand ring-2 ring-brand/35" : st === "running" ? "border-brand" : st === "waiting" ? "border-warn" : st === "failed" ? "border-bad" : "border-line hover:border-line-strong";
  return (
    <div className={`w-[300px] rounded-xl border bg-surface text-fg ${ring}`} data-node={id} data-type={node.type}>
      <div className="flex h-11 items-center gap-2 border-b px-3">
        <NodeIcon name={def.icon} className="size-4 shrink-0 text-dim" />
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{node.title || def.title}</span>
        <Status id={id} />
        {def.cost !== "instant" && !busy && <span className="nodrag flex">{(node.type.startsWith("ai.")) && <button className="btn btn-quiet btn-icon size-7!" title="Get a different result" aria-label="Get a different result" onClick={() => { if (change([{ do: "set", id, roll: (node.roll ?? 0) + 1 }])) void start([id]); }}><Dices className="size-3.5" /></button>}<button className="btn btn-quiet btn-icon size-7!" title="Run this node" aria-label={`Run ${node.title || def.title}`} onClick={() => void start([id])}>{st === "failed" ? <RotateCw className="size-3.5" /> : <Play className="size-3.5" />}</button></span>}
      </div>
      <div className="space-y-2.5 p-3 empty:hidden"><Result id={id} def={def} />{main && !(wired && main.kind !== "asset") && <ParamField node={node} def={main} compact />}</div>
      {rows > 0 && <div className="grid grid-cols-2 gap-x-3 border-t px-2 py-1.5"><div>{inputs.map((p) => <Port key={p.id} node={node} port={p} side="in" />)}</div><div>{outputs.map((p) => <Port key={p.id} node={node} port={p} side="out" />)}</div></div>}
    </div>
  );
});

export const NoteNode = memo(function NoteNode({ id, selected }: NodeProps) {
  const text = useEditor((s) => String(s.byId[id]?.params.text ?? "")), change = useEditor((s) => s.change), locked = useEditor((s) => s.readOnly || Boolean(s.draft));
  return <div className={`w-60 rounded-lg border bg-[#f5e6a8] p-3 text-[#3b3210] ${selected ? "border-brand ring-2 ring-brand/35" : "border-[#dcc873]"}`}><textarea aria-label="Note" className="nodrag nowheel block min-h-20 w-full resize-none bg-transparent text-[13px] leading-relaxed outline-none placeholder:text-[#3b321099]" placeholder="Write a note" value={text} readOnly={locked} onChange={(e) => change([{ do: "set", id, params: { text: e.target.value } }], `${id}.text`)} style={{ fieldSizing: "content" } as React.CSSProperties} /></div>;
});

export const FrameNode = memo(function FrameNode({ id, selected }: NodeProps) {
  const title = useEditor((s) => s.byId[id]?.title ?? ""), change = useEditor((s) => s.change), locked = useEditor((s) => s.readOnly || Boolean(s.draft));
  return <div className={`size-full rounded-2xl border bg-raised/50 ${selected ? "border-brand" : "border-line-strong"}`}><NodeResizer isVisible={Boolean(selected) && !locked} minWidth={240} minHeight={160} onResizeEnd={(_, p) => change([{ do: "set", id, w: Math.round(p.width), h: Math.round(p.height) }, { do: "move", to: [{ id, x: Math.round(p.x), y: Math.round(p.y) }] }])} /><input aria-label="Frame name" className="nodrag m-3 rounded bg-transparent px-1 text-sm font-semibold text-dim outline-none placeholder:text-faint focus:text-fg" placeholder="Name this frame" value={title} readOnly={locked} onChange={(e) => change([{ do: "set", id, title: e.target.value }], `${id}.title`)} /></div>;
});
