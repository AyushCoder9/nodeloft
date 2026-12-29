"use client";
import { BaseEdge, EdgeLabelRenderer, type EdgeProps, getBezierPath } from "@xyflow/react";
import { X } from "lucide-react";
import { memo } from "react";
import { portsOf } from "@/nodes/defs";
import { useEditor } from "./store";

/** A wire takes the colour of what it carries. It moves while its target is running and brightens when selected. */
export const Wire = memo(function Wire(p: EdgeProps) {
  const [path, x, y] = getBezierPath(p), type = useEditor((s) => { const n = s.byId[p.source]; return n ? (portsOf(n).outputs.find((q) => q.id === p.sourceHandleId)?.type ?? "data") : "data"; });
  const busy = useEditor((s) => s.run?.status_[p.target] === "running"), change = useEditor((s) => s.change), fresh = p.data?.mark === "added", color = fresh ? "var(--violet)" : `var(--t-${type})`;
  return <>
    <BaseEdge id={p.id} path={path} interactionWidth={22} style={{ stroke: color, strokeWidth: p.selected || busy ? 2.5 : 1.75, opacity: p.selected || busy || fresh ? 1 : 0.6, ...(fresh ? { strokeDasharray: "6 5" } : busy ? { strokeDasharray: "8 6", animation: "flow .5s linear infinite" } : {}) }} />
    {p.selected && <EdgeLabelRenderer><button className="btn btn-icon nodrag nopan pointer-events-auto absolute size-6! rounded-full!" style={{ transform: `translate(-50%,-50%) translate(${x}px,${y}px)` }} aria-label="Remove wire" onClick={() => change([{ do: "disconnect", ids: [p.id] }])}><X className="size-3" /></button></EdgeLabelRenderer>}
  </>;
});
