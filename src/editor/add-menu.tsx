"use client";
import { useMemo, useState } from "react";
import { typesFit } from "@/engine/graph";
import type { NodeDef } from "@/engine/types";
import { newId } from "@/lib/id";
import { CATEGORY_LABEL, NODE_DEFS, portsOf } from "@/nodes/defs";
import { Dialog, NodeIcon } from "@/ui/parts";
import { useEditor } from "./store";

/** Search and add a node. When opened from a wire, it offers only nodes that fit and connects the new one. */
export function AddMenu() {
  const at = useEditor((s) => s.adding), setAdding = useEditor((s) => s.setAdding), change = useEditor((s) => s.change), select = useEditor((s) => s.select), [q, setQ] = useState(""), [i, setI] = useState(0);
  const from = at?.from, origin = useEditor((s) => (from ? s.byId[from.node] : undefined)), port = origin && from ? (from.side === "source" ? portsOf(origin).outputs : portsOf(origin).inputs).find((p) => p.id === from.port) : undefined;
  const list = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return NODE_DEFS.filter((d) => (!port || (from!.side === "source" ? d.inputs.some((p) => typesFit(port.type, p.type)) : d.outputs.some((p) => typesFit(p.type, port.type)))) && words.every((w) => `${d.title} ${d.description} ${d.keywords ?? ""}`.toLowerCase().includes(w)))
      .sort((a, b) => (words.length ? Number(b.title.toLowerCase().startsWith(words[0]!)) - Number(a.title.toLowerCase().startsWith(words[0]!)) : 0));
  }, [q, port, from]);
  const close = () => { setAdding(null); setQ(""); setI(0); };
  const add = (d: NodeDef) => {
    if (!at) return;
    const id = `${d.type.split(".").pop()}-${newId(5)}`, link = port && from ? (from.side === "source" ? { do: "connect" as const, from: from.node, fromPort: from.port, to: id, toPort: (d.inputs.find((p) => p.type === port.type) ?? d.inputs.find((p) => typesFit(port.type, p.type)))!.id } : { do: "connect" as const, from: id, fromPort: d.outputs.find((p) => typesFit(p.type, port.type))!.id, to: from.node, toPort: from.port }) : null;
    if (change([{ do: "add", id, type: d.type, x: Math.round(at.x - (from?.side === "target" ? 320 : 0)), y: Math.round(at.y), ...(d.type === "frame" && { w: 640, h: 420 }) }, ...(link ? [link] : [])])) select([id]);
    close();
  };
  return (
    <Dialog open={Boolean(at)} onClose={close} title={port ? `Add a node for ${port.label.toLowerCase()}` : "Add a node"}>
      <input autoFocus className="field mb-3" placeholder="Search nodes" aria-label="Search nodes" value={q} onChange={(e) => { setQ(e.target.value); setI(0); }}
        onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setI(Math.min(list.length - 1, i + 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setI(Math.max(0, i - 1)); } else if (e.key === "Enter" && list[i]) { e.preventDefault(); add(list[i]!); } }} />
      <div role="listbox" aria-label="Nodes" className="-mx-2 max-h-[52dvh] overflow-y-auto">
        {!list.length && <p className="px-2 py-8 text-center text-dim">No node matches “{q}”.</p>}
        {list.map((d, n) => <div key={d.type}>{(n === 0 || list[n - 1]!.category !== d.category) && !q && <p className="px-2 pb-1 pt-3 text-xs font-medium text-faint first:pt-0">{CATEGORY_LABEL[d.category]}</p>}
          <button role="option" aria-selected={n === i} ref={(el) => { if (n === i) el?.scrollIntoView({ block: "nearest" }); }} onMouseMove={() => setI(n)} onClick={() => add(d)} className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left ${n === i ? "bg-raised" : ""}`}><NodeIcon name={d.icon} className="size-4 shrink-0 text-dim" /><span className="min-w-0"><span className="block text-sm font-medium">{d.title}</span><span className="block truncate text-xs text-dim">{d.description}</span></span></button></div>)}
      </div>
    </Dialog>
  );
}
