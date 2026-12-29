import { applyCommand, CommandError, type Command } from "@/engine/commands";
import { checkGraph, type Issue } from "@/engine/graph";
import { tidy } from "@/engine/layout";
import type { Graph, NodeDef, NodeOutcome } from "@/engine/types";
import { getDef, NODE_DEFS, portsOf, toText } from "@/nodes/defs";
import { templateById } from "@/templates";

/** The edits a model may ask for. Flat and string-based, because models get nested free-form objects wrong more often. */
export interface Edit {
  do: "add" | "set" | "connect" | "disconnect" | "remove" | "rename";
  id?: string; type?: string; title?: string; settings?: { name: string; value: string }[];
  from?: string; fromPort?: string; to?: string; toPort?: string; ids?: string[]; asInput?: boolean;
}

function coerce(def: NodeDef, name: string, value: string): unknown {
  const p = def.params.find((q) => q.id === name || q.label.toLowerCase() === name.toLowerCase());
  if (!p) throw new CommandError(`"${def.type}" has no setting "${name}". Available: ${def.params.map((q) => q.id).join(", ") || "none"}.`);
  if (p.kind === "number" || p.kind === "slider") { const v = Number(value); if (!Number.isFinite(v)) throw new CommandError(`${p.id} must be a number.`); return Math.min(p.max, Math.max(p.min, v)); }
  if (p.kind === "toggle") return /^(true|yes|on|1)$/i.test(value);
  if (p.kind === "select" && !p.options.some((o) => o.value === value)) { const near = p.options.find((o) => o.label.toLowerCase() === value.toLowerCase()); if (near) return near.value; throw new CommandError(`${p.id} must be one of: ${p.options.map((o) => o.value).join(", ")}.`); }
  if (p.kind === "asset") throw new CommandError("Use find_assets, then set the setting with its asset id through use_asset.");
  return value;
}

/** A private copy of the canvas the agent works on. Nothing reaches the person's workflow until they accept it. */
export class AgentSession {
  graph: Graph;
  commands: Command[] = [];
  private sent = 0;
  constructor(public readonly start: Graph, public readonly results: Record<string, NodeOutcome>, public readonly selection: string[]) { this.graph = start; }

  apply(c: Command) { this.graph = applyCommand(this.graph, c); this.commands.push(c); }
  /** Commands not yet shown to the person. */
  fresh(): Command[] { const f = this.commands.slice(this.sent); this.sent = this.commands.length; return f; }
  get newIds() { const had = new Set(this.start.nodes.map((n) => n.id)); return this.graph.nodes.filter((n) => !had.has(n.id)).map((n) => n.id); }

  edit(edits: Edit[]): { applied: number; problems: string[] } {
    const problems: string[] = [];
    let applied = 0;
    for (const [i, e] of edits.entries()) {
      try {
        if (e.do === "add") {
          const def = getDef(e.type ?? "");
          if (!def) throw new CommandError(`Unknown node type "${e.type}". Use search_nodes.`);
          const id = e.id && /^[\w-]{1,40}$/.test(e.id) ? e.id : `${def.type.split(".").pop()}-${this.graph.nodes.length + 1}`;
          this.apply({ do: "add", id, type: def.type, title: e.title, exposed: e.asInput || undefined, params: Object.fromEntries((e.settings ?? []).map((s) => { const p = def.params.find((q) => q.id === s.name || q.label.toLowerCase() === s.name.toLowerCase()); return [p?.id ?? s.name, coerce(def, s.name, s.value)]; })) });
        } else if (e.do === "set" || e.do === "rename") {
          const node = this.graph.nodes.find((n) => n.id === e.id), def = node && getDef(node.type);
          if (!def) throw new CommandError(`There is no node with the id "${e.id}".`);
          this.apply({ do: "set", id: e.id!, title: e.title, exposed: e.asInput, params: e.settings && Object.fromEntries(e.settings.map((s) => { const p = def.params.find((q) => q.id === s.name || q.label.toLowerCase() === s.name.toLowerCase()); return [p?.id ?? s.name, coerce(def, s.name, s.value)]; })) });
        } else if (e.do === "connect") {
          const a = this.graph.nodes.find((n) => n.id === e.from), b = this.graph.nodes.find((n) => n.id === e.to);
          if (!a || !b) throw new CommandError(`Cannot connect "${e.from}" to "${e.to}": one of them does not exist.`);
          const outs = portsOf(a).outputs, ins = portsOf(b).inputs, fromPort = e.fromPort || outs[0]?.id || "", type = outs.find((q) => q.id === fromPort)?.type;
          this.apply({ do: "connect", from: a.id, fromPort, to: b.id, toPort: e.toPort || ins.find((q) => q.type === type)?.id || "" });
        } else if (e.do === "disconnect") this.apply({ do: "disconnect", ids: this.graph.edges.filter((x) => (e.ids ?? []).includes(x.id) || (x.from === e.from && x.to === e.to && (!e.toPort || x.toPort === e.toPort))).map((x) => x.id) });
        else if (e.do === "remove") this.apply({ do: "remove", ids: e.ids ?? (e.id ? [e.id] : []) });
        applied++;
      } catch (err) { problems.push(`Edit ${i + 1} (${e.do}): ${err instanceof Error ? err.message : "failed"}`); }
    }
    this.place();
    return { applied, problems };
  }

  useTemplate(id: string): boolean {
    const t = templateById(id);
    if (!t) return false;
    const taken = new Set(this.graph.nodes.map((n) => n.id)), name = (x: string) => (taken.has(x) ? `${x}-2` : x);
    for (const n of t.graph.nodes) this.apply({ do: "add", id: name(n.id), type: n.type, title: n.title, params: n.params, exposed: n.exposed, x: n.x, y: n.y });
    for (const e of t.graph.edges) this.apply({ do: "connect", from: name(e.from), fromPort: e.fromPort, to: name(e.to), toPort: e.toPort });
    this.place();
    return true;
  }

  /** New nodes get a tidy position beside what is already there. Existing nodes never move. */
  private place() {
    const fresh = new Set(this.newIds);
    if (!fresh.size) return;
    const old = this.start.nodes, near = old.filter((n) => this.graph.edges.some((e) => (e.from === n.id && fresh.has(e.to)) || (e.to === n.id && fresh.has(e.from))));
    const origin = !old.length ? { x: 0, y: 0 } : near.length ? { x: Math.max(...near.map((n) => n.x)) + 380, y: Math.min(...near.map((n) => n.y)) } : { x: Math.min(...old.map((n) => n.x)), y: Math.max(...old.map((n) => n.y)) + 420 };
    this.apply({ do: "move", to: tidy(this.graph, fresh, origin) });
  }

  issues(): Issue[] { return this.graph.nodes.length ? checkGraph(this.graph) : []; }

  /** The canvas in as few words as possible. */
  describe(): string {
    if (!this.graph.nodes.length) return "The canvas is empty.";
    const short = (v: unknown) => { const s = typeof v === "string" ? v : v && typeof v === "object" && "asset" in v ? `file ${String((v as { name?: string }).name ?? "chosen")}` : JSON.stringify(v); return s.length > 160 ? `${s.slice(0, 160)}…` : s; };
    const nodes = this.graph.nodes.map((n) => {
      const def = getDef(n.type), set = Object.entries(n.params).filter(([k, v]) => { const d = def?.params.find((q) => q.id === k)?.default; return v !== d && v !== "" && v != null; }).map(([k, v]) => `${k}=${short(v)}`), r = this.results[n.id];
      return `- ${n.id} [${n.type}]${n.title ? ` "${n.title}"` : ""}${this.selection.includes(n.id) ? " (selected)" : ""}${set.length ? ` ${set.join("; ")}` : ""}${r?.status === "failed" ? ` FAILED: ${r.error}` : ""}`;
    });
    return `Nodes:\n${nodes.join("\n")}\nWires:\n${this.graph.edges.map((e) => `- ${e.from}.${e.fromPort} > ${e.to}.${e.toPort}`).join("\n") || "- none"}`;
  }
  result(id: string): string {
    const r = this.results[id];
    if (!r) return "This node has not run yet.";
    const out = Object.entries(r.outputs).map(([k, v]) => `${k}: ${v.map((x) => (x.t === "text" || x.t === "data" ? toText(x).slice(0, 1500) : `[${x.t}]`)).join(" | ")}`).join("\n");
    return `status: ${r.status}${r.error ? `\nerror: ${r.error}\nhint: ${r.hint ?? ""}` : ""}\n<output>\n${out}\n</output>`;
  }
}

/** One line per node. Full details are fetched only when needed, which keeps every request small. */
export const catalogue = () => NODE_DEFS.filter((d) => d.type !== "logic.workflow" && d.type !== "frame").map((d) => `${d.type}: ${d.description} in(${d.inputs.map((q) => `${q.id}:${q.type}${q.required ? "!" : ""}${q.multiple ? "[]" : ""}`).join(", ")}) out(${d.outputs.map((q) => `${q.id}:${q.type}`).join(", ")})`).join("\n");
export const nodeDetails = (type: string) => { const d = getDef(type); return d ? JSON.stringify({ type: d.type, about: d.description, cost: d.cost, inputs: d.inputs, outputs: d.outputs, settings: d.params.map((q) => ({ id: q.id, kind: q.kind, default: q.default, ...("options" in q && { options: q.options.map((o) => o.value) }), ...("min" in q && { min: q.min, max: q.max }), help: q.help })) }) : `Unknown type "${type}".`; };
