import { MODELS } from "@/ai/models";
import { applyCommand, CommandError, type Command } from "@/engine/commands";
import { checkGraph, type Issue, typesFit } from "@/engine/graph";
import { clearOf, tidy } from "@/engine/layout";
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
  // Models like to name models they remember. Only real ones count; anything else becomes the default.
  if (p.kind === "model") return MODELS.find((m) => m.family === p.family && (m.id === value || m.label.toLowerCase() === value.toLowerCase()))?.id ?? p.default;
  if (p.kind === "asset") return null; // Only the person can choose a file, so an invented one is ignored.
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

  /** Settings the model sent, sorted into real ones, flags put in the wrong place, and mistakes. */
  private settings(def: NodeDef, list: Edit["settings"] = []) {
    const params: Record<string, unknown> = {}, wrong: string[] = [];
    let asInput: boolean | undefined;
    for (const { name, value } of list) {
      if (/^as_?input$/i.test(name)) { asInput = /^(true|yes|1)$/i.test(value); continue; }
      const p = def.params.find((q) => q.id === name || q.label.toLowerCase() === name.toLowerCase());
      // Naming an input port here is harmless: the wire that fills it is a separate edit.
      if (!p && def.inputs.some((q) => q.id === name)) continue;
      if (p?.kind === "asset") continue;
      // "prompt" on a plain text node means its text.
      if (!p && def.params.length === 1 && def.params[0]!.kind === "textarea") { params[def.params[0]!.id] = value; continue; }
      try { params[p?.id ?? name] = coerce(def, name, value); } catch (e) { wrong.push(e instanceof Error ? e.message : "Unknown setting."); }
    }
    return { params, asInput, wrong };
  }

  /** Finds the ports a wire means. A slightly wrong name is matched by type when that leaves no doubt. */
  private ports(a: Graph["nodes"][number], b: Graph["nodes"][number], from?: string, to?: string) {
    const outs = portsOf(a).outputs, ins = portsOf(b).inputs, clean = (x?: string) => x?.replace(/\[\]$/, "").toLowerCase(), find = <T extends { id: string; label: string }>(l: T[], x?: string) => l.find((q) => q.id === clean(x) || q.label.toLowerCase() === clean(x));
    const taken = (id: string) => this.graph.edges.some((e) => e.to === b.id && e.toPort === id);
    let out = find(outs, from), into = find(ins, to);
    if (!out) out = into ? outs.find((q) => typesFit(q.type, into!.type)) : outs.find((q) => ins.some((x) => typesFit(q.type, x.type)));
    if (out && (!into || !typesFit(out.type, into.type))) { const fit = ins.filter((q) => typesFit(out!.type, q.type)); if (!into || fit.length === 1) into = fit.find((q) => q.multiple || !taken(q.id)) ?? fit[0] ?? into; }
    return { fromPort: out?.id ?? from ?? "", toPort: into?.id ?? to ?? "" };
  }

  edit(edits: Edit[]): { applied: number; problems: string[] } {
    const problems: string[] = [], had = new Set(this.start.nodes.map((n) => n.id)), renamed = new Map<string, string>(), ref = (id?: string) => renamed.get(id ?? "") ?? id ?? "";
    let applied = 0;
    for (const [i, e] of edits.entries()) {
      const say = (m: string) => problems.push(`Edit ${i + 1} (${e.do}): ${m}`);
      try {
        if (e.do === "add" || e.do === "set" || e.do === "rename") {
          const old = this.graph.nodes.find((n) => n.id === ref(e.id)), again = e.do === "add" && old && !had.has(old.id) && old.type === e.type, def = getDef(e.do === "add" ? (e.type ?? "") : (old?.type ?? ""));
          if (!def) throw new CommandError(e.do === "add" ? `Unknown node type "${e.type}". Choose one from the list of node types.` : `There is no node with the id "${e.id}".`);
          const { params, asInput = e.asInput, wrong } = this.settings(def, e.settings);
          if (e.do === "add" && !again) {
            let id = e.id && /^[\w-]{1,40}$/.test(e.id) ? e.id : def.type.split(".").pop()!;
            if (this.graph.nodes.some((n) => n.id === id)) { let k = 2; while (this.graph.nodes.some((n) => n.id === `${id}-${k}`)) k++; id = `${id}-${k}`; }
            if (e.id) renamed.set(e.id, id);
            this.apply({ do: "add", id, type: def.type, title: e.title, exposed: asInput || undefined, params });
          } else this.apply({ do: "set", id: old!.id, title: e.title, exposed: asInput, params });
          wrong.forEach(say);
        } else if (e.do === "connect") {
          const a = this.graph.nodes.find((n) => n.id === ref(e.from)), b = this.graph.nodes.find((n) => n.id === ref(e.to));
          if (!a || !b) throw new CommandError(`Cannot connect "${e.from}" to "${e.to}": one of them does not exist.`);
          this.apply({ do: "connect", from: a.id, to: b.id, ...this.ports(a, b, e.fromPort, e.toPort) });
        } else if (e.do === "disconnect") this.apply({ do: "disconnect", ids: this.graph.edges.filter((x) => (e.ids ?? []).includes(x.id) || (x.from === ref(e.from) && x.to === ref(e.to) && (!e.toPort || x.toPort === e.toPort))).map((x) => x.id) });
        else if (e.do === "remove") {
          const ids = (e.ids ?? (e.id ? [e.id] : [])).map(ref).filter((id) => this.graph.nodes.some((n) => n.id === id));
          if (!ids.length) throw new CommandError("None of these nodes exist.");
          this.apply({ do: "remove", ids });
        }
        applied++;
      } catch (err) { say(err instanceof Error ? err.message : "failed"); }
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
    this.apply({ do: "move", to: clearOf(this.graph, tidy(this.graph, fresh, origin)) });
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
export const catalogue = () => NODE_DEFS.filter((d) => d.type !== "logic.workflow" && d.type !== "frame").map((d) => `${d.type}: ${d.description} in(${d.inputs.map((q) => `${q.id}:${q.type}${q.required ? "!" : ""}${q.multiple ? "[]" : ""}`).join(", ")}) out(${d.outputs.map((q) => `${q.id}:${q.type}`).join(", ")}) settings(${d.params.map((q) => `${q.id}${q.kind === "select" ? `=${q.options.map((o) => o.value).join("|")}` : "min" in q ? `=${q.min}..${q.max}` : ""}`).join(", ")})`).join("\n");
export const nodeDetails = (type: string) => { const d = getDef(type); return d ? JSON.stringify({ type: d.type, about: d.description, cost: d.cost, inputs: d.inputs, outputs: d.outputs, settings: d.params.map((q) => ({ id: q.id, kind: q.kind, default: q.default, ...("options" in q && { options: q.options.map((o) => o.value) }), ...("min" in q && { min: q.min, max: q.max }), help: q.help })) }) : `Unknown type "${type}".`; };
