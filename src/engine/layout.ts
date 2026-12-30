import { getDef } from "@/nodes/defs";
import { downstreamOf, topoOrder } from "./graph";
import type { Graph } from "./types";

const COL = 380, GAP = 40;
/** The tallest a card gets once it shows a result, so results never push nodes into each other. */
export function heightOf(type: string): number {
  const def = getDef(type);
  if (!def || def.decorative) return 140;
  const typed = /^(input\.(text|web)|ai\.(text|list|image|edit|video|agent)|logic\.(template|approval)|image\.text)$/.test(type) ? 82 : 0, shows = type === "input.text" || type.startsWith("logic.") ? 0 : type.startsWith("input.") && type !== "input.web" ? 210 : 186;
  return 44 + 26 + typed + shows + 14 + Math.max(def.inputs.length, type === "output" ? 0 : def.outputs.length) * 24;
}

/** Tidy left-to-right layout. Only moves the given nodes when `only` is set. */
export function tidy(graph: Graph, only?: Set<string>, origin = { x: 0, y: 0 }): { id: string; x: number; y: number }[] {
  const nodes = graph.nodes.filter((n) => n.type !== "frame" && n.type !== "note" && (!only || only.has(n.id))), ids = new Set(nodes.map((n) => n.id));
  const edges = graph.edges.filter((e) => ids.has(e.from) && ids.has(e.to)), order = topoOrder(nodes, edges) ?? nodes, col = new Map<string, number>();
  for (const n of order) col.set(n.id, Math.max(0, ...edges.filter((e) => e.to === n.id).map((e) => (col.get(e.from) ?? 0) + 1)));
  // Pull a source next to the first node that uses it, which shortens long wires.
  for (const n of [...order].reverse()) {
    const outs = edges.filter((e) => e.from === n.id).map((e) => col.get(e.to)!);
    if (outs.length && !edges.some((e) => e.to === n.id)) col.set(n.id, Math.max(0, Math.min(...outs) - 1));
  }
  const columns: string[][] = [], byId = new Map(nodes.map((n) => [n.id, n])), y = new Map<string, number>();
  for (const n of order) (columns[col.get(n.id)!] ??= []).push(n.id);
  const height = (list: string[]) => list.reduce((s, id) => s + (byId.get(id)!.h ?? heightOf(byId.get(id)!.type)) + GAP, -GAP);
  const tallest = Math.max(0, ...columns.filter(Boolean).map(height));
  columns.forEach((list, c) => {
    if (!list) return;
    const centre = (id: string) => { const from = edges.filter((e) => e.to === id).map((e) => y.get(e.from) ?? 0); return from.length ? from.reduce((a, b) => a + b, 0) / from.length : byId.get(id)!.y; };
    if (c > 0) list.sort((a, b) => centre(a) - centre(b));
    let top = (tallest - height(list)) / 2;
    for (const id of list) { const h = byId.get(id)!.h ?? heightOf(byId.get(id)!.type); y.set(id, top + h / 2); top += h + GAP; }
  });
  return nodes.map((n) => ({ id: n.id, x: origin.x + col.get(n.id)! * COL, y: Math.round(origin.y + y.get(n.id)! - (n.h ?? heightOf(n.type)) / 2) }));
}

/** Slides a group of new positions down, as one piece, until it covers none of the other nodes. */
export function clearOf(graph: Graph, moved: { id: string; x: number; y: number }[]): { id: string; x: number; y: number }[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n])), going = new Set(moved.map((m) => m.id)), tall = (id: string) => byId.get(id)!.h ?? heightOf(byId.get(id)!.type);
  const fixed = graph.nodes.filter((n) => !going.has(n.id) && n.type !== "frame").sort((a, b) => a.y - b.y);
  let down = 0;
  // Each hit moves the group below that node, so this ends after at most a few passes over the list.
  for (let again = true; again; ) {
    again = false;
    for (const f of fixed) for (const m of moved) if (Math.abs(m.x - f.x) < COL - GAP && m.y + down < f.y + tall(f.id) + GAP && f.y < m.y + down + tall(m.id) + GAP) { down = f.y + tall(f.id) + GAP - m.y; again = true; }
  }
  return down ? moved.map((m) => ({ ...m, y: Math.round(m.y + down) })) : moved;
}

export { downstreamOf };
