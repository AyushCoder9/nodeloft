import { MODELS } from "@/ai/models";
import { getDef, portsOf, type SubflowRef } from "@/nodes/defs";
import type { Graph, GraphEdge, GraphNode, PortDef, PortType } from "./types";

export interface Issue {
  level: "error" | "warning";
  code: "unknown_node" | "missing_input" | "bad_wire" | "wrong_type" | "loop" | "empty" | "duplicate" | "needs_key" | "needs_file" /* only the person can provide it: a file or an address */ | "unused" | "bad_param";
  node?: string;
  edge?: string;
  port?: string;
  message: string;
}

/** Text ports also take data, because data has a readable text form. Everything else must match. */
export const typesFit = (from: PortType, to: PortType) => from === to || (from === "data" && to === "text");

const nameOf = (n: GraphNode) => n.title || getDef(n.type)?.title || n.type;

/** True when `to` already leads to `from`, so a new wire would close a loop. */
export function makesLoop(edges: GraphEdge[], from: string, to: string): boolean {
  if (from === to) return true;
  const next = new Map<string, string[]>();
  for (const e of edges) next.set(e.from, [...(next.get(e.from) ?? []), e.to]);
  const seen = new Set<string>(), stack = [to];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === from) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(next.get(id) ?? []));
  }
  return false;
}

/** Why a wire is not allowed, or null when it is fine. */
export function wireProblem(graph: Graph, wire: Omit<GraphEdge, "id">): string | null {
  const a = graph.nodes.find((n) => n.id === wire.from), b = graph.nodes.find((n) => n.id === wire.to);
  if (!a || !b) return "One end of this wire does not exist.";
  const out = portsOf(a).outputs.find((q) => q.id === wire.fromPort), inp = portsOf(b).inputs.find((q) => q.id === wire.toPort);
  if (!out) return `"${nameOf(a)}" has no output called "${wire.fromPort}".`;
  if (!inp) return `"${nameOf(b)}" has no input called "${wire.toPort}".`;
  if (!typesFit(out.type, inp.type)) return `${out.label} is ${out.type}, but ${inp.label} needs ${inp.type}.`;
  if (makesLoop(graph.edges, wire.from, wire.to)) return "This would make a loop, so the workflow could never finish.";
  return null;
}

/** Nodes in an order where each comes after everything it needs. Null when there is a loop. */
export function topoOrder(nodes: GraphNode[], edges: GraphEdge[]): GraphNode[] | null {
  const ids = new Set(nodes.map((n) => n.id)), waiting = new Map(nodes.map((n) => [n.id, 0])), next = new Map<string, string[]>();
  for (const e of edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) continue;
    waiting.set(e.to, waiting.get(e.to)! + 1);
    next.set(e.from, [...(next.get(e.from) ?? []), e.to]);
  }
  const byId = new Map(nodes.map((n) => [n.id, n])), ready = nodes.filter((n) => waiting.get(n.id) === 0), order: GraphNode[] = [];
  for (let i = 0; i < ready.length; i++) {
    const n = ready[i]!;
    order.push(n);
    for (const id of next.get(n.id) ?? []) {
      const left = waiting.get(id)! - 1;
      waiting.set(id, left);
      if (left === 0) ready.push(byId.get(id)!);
    }
  }
  return order.length === nodes.length ? order : null;
}

export function upstreamOf(edges: GraphEdge[], targets: string[]): Set<string> {
  const need = new Set(targets), stack = [...targets];
  while (stack.length) {
    const id = stack.pop()!;
    for (const e of edges) if (e.to === id && !need.has(e.from)) { need.add(e.from); stack.push(e.from); }
  }
  return need;
}

export function downstreamOf(edges: GraphEdge[], starts: string[]): Set<string> {
  const found = new Set(starts), stack = [...starts];
  while (stack.length) {
    const id = stack.pop()!;
    for (const e of edges) if (e.from === id && !found.has(e.to)) { found.add(e.to); stack.push(e.to); }
  }
  return found;
}

const isEmpty = (v: unknown) => v == null || (typeof v === "string" && v.trim() === "");

/** The same checks for people, the agent and the API. */
export function checkGraph(graph: Graph, only?: Set<string>): Issue[] {
  const issues: Issue[] = [], nodes = graph.nodes.filter((n) => !getDef(n.type)?.decorative), ids = new Set<string>();
  if (!nodes.length) return [{ level: "error", code: "empty", message: "The canvas is empty. Add a node or start from a template." }];

  for (const n of nodes) {
    if (ids.has(n.id)) issues.push({ level: "error", code: "duplicate", node: n.id, message: `Two nodes share the id "${n.id}".` });
    ids.add(n.id);
  }
  for (const e of graph.edges) {
    const without = { nodes: graph.nodes, edges: graph.edges.filter((o) => o.id !== e.id) };
    const why = wireProblem(without, e);
    if (why) issues.push({ level: "error", code: why.includes("loop") ? "loop" : why.includes("needs") ? "wrong_type" : "bad_wire", edge: e.id, node: e.to, port: e.toPort, message: why });
  }
  for (const n of nodes) {
    if (only && !only.has(n.id)) continue;
    const def = getDef(n.type);
    if (!def) { issues.push({ level: "error", code: "unknown_node", node: n.id, message: `There is no node type called "${n.type}".` }); continue; }
    const wired = new Set(graph.edges.filter((e) => e.to === n.id).map((e) => e.toPort)), name = nameOf(n);
    for (const q of portsOf(n).inputs) {
      if (q.required && !wired.has(q.id)) issues.push({ level: "error", code: "missing_input", node: n.id, port: q.id, message: `"${name}" needs ${q.type === "image" ? "an image" : q.type === "audio" ? "audio" : `a ${q.type} input`} connected to ${q.label}.` });
    }
    for (const q of def.params) {
      const v = n.params[q.id];
      if (q.kind === "select" && v != null && !q.options.some((o) => o.value === v)) issues.push({ level: "error", code: "bad_param", node: n.id, port: q.id, message: `"${name}": ${q.label} cannot be "${String(v)}". Use one of: ${q.options.map((o) => o.value).join(", ")}.` });
      if (q.kind === "model" && v != null && v !== "auto" && !MODELS.some((m) => m.id === v && m.family === q.family)) issues.push({ level: "error", code: "bad_param", node: n.id, port: q.id, message: `"${name}": the model "${String(v)}" is not available. Choose another one.` });
      if ((q.kind === "number" || q.kind === "slider") && v != null && (typeof v !== "number" || !Number.isFinite(v) || v < q.min || v > q.max)) issues.push({ level: "error", code: "bad_param", node: n.id, port: q.id, message: `"${name}": ${q.label} must be a number from ${q.min} to ${q.max}.` });
    }
    if (n.type.startsWith("input.") && def.params[0]?.kind === "asset" && !n.params.asset) issues.push({ level: "error", code: "needs_file", node: n.id, port: "asset", message: `"${name}" has no file yet. Upload one or pick it from your assets.` });
    if (n.type === "logic.workflow" && !n.params.workflow) issues.push({ level: "error", code: "missing_input", node: n.id, port: "workflow", message: `"${name}" has no workflow chosen.` });
    const main = ({ "ai.text": "prompt", "ai.list": "prompt", "ai.image": "prompt", "ai.edit": "prompt", "ai.video": "prompt", "ai.agent": "goal", "input.web": "url" } as Record<string, string>)[n.type];
    if (main && !wired.has(main) && isEmpty(n.params[main]) && !(n.type === "ai.text" && (wired.has("context") || wired.has("images")))) {
      issues.push({ level: "error", code: main === "url" ? "needs_file" : "missing_input", node: n.id, port: main, message: `"${name}" needs a ${main === "url" ? "web address" : main}. Type one or connect a text node.` });
    }
  }
  return issues;
}

export interface PlanNode {
  id: string;
  type: string;
  title: string;
  params: Record<string, unknown>;
  roll: number;
  inputs: PortDef[];
  /** Wires into this node, in the order their sources sit on the canvas. */
  wires: { port: string; from: string; fromPort: string }[];
}

/** Turns a graph into the ordered list the engine runs. Throws when the graph has errors. */
export function buildPlan(graph: Graph, targets?: string[]): PlanNode[] {
  const need = targets?.length ? upstreamOf(graph.edges, targets) : undefined;
  const errors = checkGraph(graph, need).filter((i) => i.level === "error" && (!need || !i.node || need.has(i.node)));
  if (errors.length) throw new GraphError(errors);
  const nodes = graph.nodes.filter((n) => !getDef(n.type)?.decorative && (!need || need.has(n.id)));
  const at = new Map(graph.nodes.map((n) => [n.id, n]));
  const edges = graph.edges.filter((e) => nodes.some((n) => n.id === e.from) && nodes.some((n) => n.id === e.to));
  return topoOrder(nodes, edges)!.map((n) => ({
    id: n.id, type: n.type, title: nameOf(n), params: n.params, roll: n.roll ?? 0, inputs: portsOf(n).inputs,
    wires: edges.filter((e) => e.to === n.id)
      .sort((a, b) => at.get(a.from)!.y - at.get(b.from)!.y || at.get(a.from)!.x - at.get(b.from)!.x || (a.from < b.from ? -1 : 1))
      .map((e) => ({ port: e.toPort, from: e.from, fromPort: e.fromPort })),
  }));
}

export class GraphError extends Error {
  constructor(public issues: Issue[]) { super(issues[0]?.message ?? "This workflow has a problem."); this.name = "GraphError"; }
}

/**
 * Replaces each sub-workflow node with the nodes of the workflow it wraps, so the
 * engine only ever sees one flat graph. Ids become "parent/child".
 */
export async function expandSubflows(graph: Graph, load: (id: string) => Promise<Graph | null>, trail: string[] = []): Promise<Graph> {
  let { nodes, edges } = graph;
  for (const s of graph.nodes.filter((n) => n.type === "logic.workflow")) {
    const ref = s.params.workflow as SubflowRef | null;
    if (!ref) continue;
    const fail = (message: string) => new GraphError([{ level: "error", code: "bad_param", node: s.id, message }]);
    if (trail.includes(ref.id) || trail.length >= 3) throw fail(`"${ref.name}" contains itself, or is nested too deeply.`);
    const raw = await load(ref.id);
    if (!raw) throw fail(`The workflow "${ref.name}" no longer exists.`);
    const child = await expandSubflows(raw, load, [...trail, ref.id]), pre = (id: string) => `${s.id}/${id}`;
    const into = edges.filter((e) => e.to === s.id), out = edges.filter((e) => e.from === s.id), replaced = new Set(into.map((e) => e.toPort));
    const kept = child.nodes.filter((n) => !replaced.has(n.id)).map((n) => ({ ...n, id: pre(n.id), x: s.x + n.x / 1000, y: s.y + n.y / 1000, exposed: false }));
    const inner = child.edges.flatMap((e): GraphEdge[] => {
      if (!replaced.has(e.from)) return [{ ...e, id: pre(e.id), from: pre(e.from), to: pre(e.to) }];
      return into.filter((w) => w.toPort === e.from).map((w) => ({ id: pre(e.id), from: w.from, fromPort: w.fromPort, to: pre(e.to), toPort: e.toPort }));
    });
    const outer = out.map((e) => { const [id, port] = e.fromPort.split(":"); return { ...e, from: pre(id!), fromPort: port! }; });
    nodes = [...nodes.filter((n) => n.id !== s.id), ...kept];
    edges = [...edges.filter((e) => e.from !== s.id && e.to !== s.id), ...inner, ...outer];
  }
  return { nodes, edges };
}
