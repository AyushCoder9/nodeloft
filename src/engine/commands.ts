import { defaultParams, getDef } from "@/nodes/defs";
import { wireProblem } from "./graph";
import type { Graph, GraphEdge, GraphNode } from "./types";

/** The only ways a graph can change. People, the agent, paste and import all use these. */
export type Command =
  | { do: "add"; id: string; type: string; x?: number; y?: number; w?: number; h?: number; title?: string; params?: Record<string, unknown>; exposed?: boolean }
  | { do: "set"; id: string; params?: Record<string, unknown>; title?: string; exposed?: boolean; roll?: number; w?: number; h?: number }
  | { do: "move"; to: { id: string; x: number; y: number }[] }
  | { do: "connect"; from: string; fromPort: string; to: string; toPort: string }
  | { do: "disconnect"; ids: string[] }
  | { do: "remove"; ids: string[] };

export class CommandError extends Error {}

export const edgeId = (e: Omit<GraphEdge, "id">) => `${e.from}.${e.fromPort}>${e.to}.${e.toPort}`;

export function applyCommand(g: Graph, c: Command): Graph {
  switch (c.do) {
    case "add": {
      const def = getDef(c.type);
      if (!def) throw new CommandError(`There is no node type called "${c.type}".`);
      if (!c.id || g.nodes.some((n) => n.id === c.id)) throw new CommandError(`The id "${c.id}" is already used.`);
      const node: GraphNode = { id: c.id, type: c.type, x: c.x ?? 0, y: c.y ?? 0, params: { ...defaultParams(def), ...known(def.params.map((q) => q.id), c.params) } };
      if (c.title) node.title = c.title;
      if (c.w) node.w = c.w;
      if (c.h) node.h = c.h;
      if (c.exposed) node.exposed = true;
      return { ...g, nodes: [...g.nodes, node] };
    }
    case "set": {
      const old = g.nodes.find((n) => n.id === c.id);
      if (!old) throw new CommandError(`There is no node with the id "${c.id}".`);
      const next: GraphNode = { ...old };
      if (c.params) next.params = { ...old.params, ...known(getDef(old.type)!.params.map((q) => q.id), c.params) };
      if (c.title !== undefined) next.title = c.title || undefined;
      if (c.exposed !== undefined) next.exposed = c.exposed || undefined;
      if (c.roll !== undefined) next.roll = c.roll;
      if (c.w !== undefined) next.w = c.w;
      if (c.h !== undefined) next.h = c.h;
      return { ...g, nodes: g.nodes.map((n) => (n.id === c.id ? next : n)) };
    }
    case "move": {
      const to = new Map(c.to.map((m) => [m.id, m]));
      return { ...g, nodes: g.nodes.map((n) => { const m = to.get(n.id); return m && (m.x !== n.x || m.y !== n.y) ? { ...n, x: m.x, y: m.y } : n; }) };
    }
    case "connect": {
      const wire = { from: c.from, fromPort: c.fromPort, to: c.to, toPort: c.toPort }, id = edgeId(wire);
      if (g.edges.some((e) => e.id === id)) return g;
      const why = wireProblem(g, wire);
      if (why) throw new CommandError(why);
      return { ...g, edges: [...g.edges, { id, ...wire }] };
    }
    case "disconnect": return { ...g, edges: g.edges.filter((e) => !c.ids.includes(e.id)) };
    case "remove": return { nodes: g.nodes.filter((n) => !c.ids.includes(n.id)), edges: g.edges.filter((e) => !c.ids.includes(e.from) && !c.ids.includes(e.to)) };
  }
}

export const applyAll = (g: Graph, list: Command[]) => list.reduce(applyCommand, g);

function known(ids: string[], params: Record<string, unknown> = {}) {
  const extra = Object.keys(params).filter((k) => !ids.includes(k));
  if (extra.length) throw new CommandError(`Unknown setting: ${extra.join(", ")}. Available: ${ids.join(", ") || "none"}.`);
  return params;
}

/** A small, mergeable description of what differs between two graphs. Used for saving and for comparing versions. */
export interface GraphPatch { nodes: GraphNode[]; edges: GraphEdge[]; gone: string[]; cut: string[] }

const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

export function diffGraphs(a: Graph, b: Graph): GraphPatch {
  const an = new Map(a.nodes.map((n) => [n.id, n])), ae = new Set(a.edges.map((e) => e.id)), bn = new Set(b.nodes.map((n) => n.id)), be = new Set(b.edges.map((e) => e.id));
  return {
    nodes: b.nodes.filter((n) => { const o = an.get(n.id); return !o || (o !== n && !same(o, n)); }),
    edges: b.edges.filter((e) => !ae.has(e.id)),
    gone: a.nodes.filter((n) => !bn.has(n.id)).map((n) => n.id),
    cut: a.edges.filter((e) => !be.has(e.id)).map((e) => e.id),
  };
}

export const isEmptyPatch = (p: GraphPatch) => !p.nodes.length && !p.edges.length && !p.gone.length && !p.cut.length;

export function applyPatch(g: Graph, p: GraphPatch): Graph {
  const up = new Map(p.nodes.map((n) => [n.id, n])), nodes = g.nodes.filter((n) => !p.gone.includes(n.id)).map((n) => { const u = up.get(n.id); up.delete(n.id); return u ?? n; });
  nodes.push(...up.values());
  const ids = new Set(nodes.map((n) => n.id)), edges = new Map(g.edges.filter((e) => !p.cut.includes(e.id)).map((e) => [e.id, e]));
  for (const e of p.edges) edges.set(e.id, e);
  return { nodes, edges: [...edges.values()].filter((e) => ids.has(e.from) && ids.has(e.to)) };
}
