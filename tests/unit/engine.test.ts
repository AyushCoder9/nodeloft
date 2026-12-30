import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { applyAll, applyPatch, diffGraphs, type Command } from "@/engine/commands";
import { buildPlan, checkGraph, expandSubflows, GraphError, topoOrder, wireProblem } from "@/engine/graph";
import { clearOf, heightOf, tidy } from "@/engine/layout";
import { runStatus, schedule } from "@/engine/schedule";
import type { Graph, NodeOutcome, Value } from "@/engine/types";
import { EMPTY_GRAPH } from "@/engine/types";

const text = (s: string): Value => ({ t: "text", text: s });
const ok = (out: Record<string, Value[]>): NodeOutcome => ({ status: "done", outputs: out });
const build = (...c: Command[]) => applyAll(EMPTY_GRAPH, c);
const img = (id: string, y: number): Command => ({ do: "add", id, type: "input.image", y, params: { asset: id } });

describe("checker", () => {
  it("rejects wrong types and loops with a readable reason", () => {
    const g = build({ do: "add", id: "a", type: "input.text", params: { text: "x" } }, { do: "add", id: "b", type: "image.crop" }, { do: "add", id: "c", type: "ai.text" }, { do: "add", id: "d", type: "ai.text" }, { do: "connect", from: "c", fromPort: "text", to: "d", toPort: "prompt" });
    expect(wireProblem(g, { from: "a", fromPort: "text", to: "b", toPort: "image" })).toMatch(/is text, but Image needs image/);
    expect(wireProblem(g, { from: "d", fromPort: "text", to: "c", toPort: "prompt" })).toMatch(/loop/);
  });
  it("names the node and input that is missing", () => {
    const issues = checkGraph(build({ do: "add", id: "b", type: "image.crop", title: "Trim" }));
    expect(issues[0]).toMatchObject({ code: "missing_input", node: "b", port: "image" });
    expect(issues[0]!.message).toContain('"Trim"');
  });
  it("only checks what a partial run needs", () => {
    const g = build({ do: "add", id: "a", type: "input.text", params: { text: "x" } }, { do: "add", id: "ok", type: "ai.text" }, { do: "add", id: "broken", type: "image.crop" }, { do: "connect", from: "a", fromPort: "text", to: "ok", toPort: "prompt" });
    expect(buildPlan(g, ["ok"]).map((n) => n.id)).toEqual(["a", "ok"]);
    expect(() => buildPlan(g)).toThrow(GraphError);
  });
});

describe("schedule", () => {
  it("passes every wired image, in canvas order", async () => {
    const g = build(img("low", 300), img("top", 0), img("mid", 100), { do: "add", id: "ai", type: "ai.text", params: { prompt: "describe" } },
      ...["low", "top", "mid"].map((id): Command => ({ do: "connect", from: id, fromPort: "image", to: "ai", toPort: "images" })));
    let got: string[] = [];
    await schedule(buildPlan(g), async (n, i) => {
      if (n.id === "ai") got = i.images!.map((v) => (v as { asset: string }).asset);
      return ok(n.id === "ai" ? { text: [text("ok")] } : { image: [{ t: "image", asset: n.id, hash: n.id }] });
    });
    expect(got).toEqual(["top", "mid", "low"]);
  });
  it("does not run nodes after a failure and reports a partial result", async () => {
    const g = build({ do: "add", id: "a", type: "ai.text", params: { prompt: "x" } }, { do: "add", id: "b", type: "ai.text" }, { do: "add", id: "c", type: "ai.text" }, { do: "add", id: "z", type: "input.text", params: { text: "k" } },
      { do: "connect", from: "a", fromPort: "text", to: "b", toPort: "prompt" }, { do: "connect", from: "b", fromPort: "text", to: "c", toPort: "prompt" });
    const ran: string[] = [];
    const r = await schedule(buildPlan(g), async (n) => { ran.push(n.id); return n.id === "a" ? { status: "failed", outputs: {}, error: "no" } : ok({ text: [text("k")] }); });
    expect(ran.sort()).toEqual(["a", "z"]);
    expect([r.b!.status, r.c!.status]).toEqual(["skipped", "skipped"]);
    expect(runStatus(r)).toBe("partial");
  });
  it("starts a node when its own inputs are ready, not when the whole level is", async () => {
    const g = build({ do: "add", id: "slow", type: "ai.text", params: { prompt: "x" } }, { do: "add", id: "fast", type: "ai.text", params: { prompt: "x" } }, { do: "add", id: "after", type: "ai.text" }, { do: "connect", from: "fast", fromPort: "text", to: "after", toPort: "prompt" });
    const done: string[] = [];
    await schedule(buildPlan(g), async (n) => { await new Promise((r) => setTimeout(r, n.id === "slow" ? 60 : 5)); done.push(n.id); return ok({ text: [text("k")] }); });
    expect(done).toEqual(["fast", "after", "slow"]);
  });
  it("skips only the branch that was not taken", async () => {
    const g = build({ do: "add", id: "t", type: "input.text", params: { text: "x" } }, { do: "add", id: "if", type: "logic.router" }, { do: "add", id: "y", type: "ai.text" }, { do: "add", id: "n", type: "ai.text" },
      { do: "connect", from: "t", fromPort: "text", to: "if", toPort: "text" }, { do: "connect", from: "if", fromPort: "yes", to: "y", toPort: "prompt" }, { do: "connect", from: "if", fromPort: "no", to: "n", toPort: "prompt" });
    const r = await schedule(buildPlan(g), async (n) => ok(n.id === "if" ? { yes: [text("x")], no: [] } : { text: [text("x")] }));
    expect([r.y!.status, r.n!.status, runStatus(r)]).toEqual(["done", "skipped", "done"]);
  });
});

/** Random loop-free graphs of "Ask AI" nodes. */
const dag = fc.integer({ min: 1, max: 24 }).chain((n) => fc.record({ n: fc.constant(n), pairs: fc.array(fc.tuple(fc.nat(n - 1), fc.nat(n - 1)), { maxLength: 60 }), fail: fc.uniqueArray(fc.nat(n - 1), { maxLength: 3 }), atOnce: fc.integer({ min: 1, max: 5 }) }));
const toGraph = (n: number, pairs: [number, number][]): Graph => ({
  nodes: Array.from({ length: n }, (_, i) => ({ id: `n${i}`, type: "ai.text", x: i, y: i, params: { prompt: "x" } })),
  edges: [...new Map(pairs.filter(([a, b]) => a !== b).map(([a, b]) => { const [f, t] = [Math.min(a, b), Math.max(a, b)]; return [`${f}-${t}`, { id: `${f}-${t}`, from: `n${f}`, fromPort: "text", to: `n${t}`, toPort: "context" }] as const; })).values()],
});

describe("random graphs", () => {
  it("runs every node at most once, after its inputs, within the limit, and never after a failure", () => fc.assert(fc.asyncProperty(dag, async ({ n, pairs, fail, atOnce }) => {
    const g = toGraph(n, pairs), finished = new Set<string>(), seen = new Set<string>(), bad = new Set(fail.map((i) => `n${i}`));
    let now = 0;
    const r = await schedule(buildPlan(g), async (node) => {
      expect(seen.has(node.id)).toBe(false);
      seen.add(node.id);
      for (const w of node.wires) { expect(finished.has(w.from)).toBe(true); expect(bad.has(w.from)).toBe(false); }
      expect(++now).toBeLessThanOrEqual(atOnce);
      await new Promise((go) => setImmediate(go));
      now--; finished.add(node.id);
      return bad.has(node.id) ? { status: "failed", outputs: {} } : ok({ text: [text(node.id)] });
    }, { atOnce });
    expect(Object.keys(r)).toHaveLength(n);
  }), { numRuns: 300 }));
  it("a patch between two graphs always recreates the second one", () => fc.assert(fc.property(dag, dag, (a, b) => {
    const A = toGraph(a.n, a.pairs), B = toGraph(b.n, b.pairs), C = applyPatch(A, diffGraphs(A, B)), key = (g: Graph) => [g.nodes.map((n) => n.id).sort(), g.edges.map((e) => e.id).sort()];
    expect(key(C)).toEqual(key(B));
  }), { numRuns: 200 }));
  it("tidy layout never overlaps nodes and always points right", () => fc.assert(fc.property(dag, ({ n, pairs }) => {
    const g = toGraph(n, pairs), at = new Map(tidy(g).map((m) => [m.id, m]));
    for (const e of g.edges) expect(at.get(e.from)!.x).toBeLessThan(at.get(e.to)!.x);
    const spots = [...at.values()];
    for (const a of spots) for (const b of spots) if (a !== b && a.x === b.x) expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(heightOf("ai.text"));
    expect(topoOrder(g.nodes, g.edges)).not.toBeNull();
  }), { numRuns: 100 }));
  it("nodes added to a busy canvas never cover the ones already there", () => fc.assert(fc.property(dag, fc.integer({ min: 1, max: 4 }), ({ n, pairs }, extra) => {
    const g = toGraph(n, pairs), old = applyAll(g, [{ do: "move", to: tidy(g) }]), fresh = Array.from({ length: extra }, (_, i) => `new${i}`), both = applyAll(old, fresh.map((id) => ({ do: "add" as const, id, type: "ai.text" })));
    const moved = clearOf(both, tidy(both, new Set(fresh), { x: 380, y: 0 }));
    for (const m of moved) for (const o of old.nodes) if (Math.abs(m.x - o.x) < 340) expect(Math.abs(m.y - o.y)).toBeGreaterThanOrEqual(heightOf("ai.text"));
  }), { numRuns: 100 }));
});

it("sub-workflows become part of one flat graph", async () => {
  const child = build({ do: "add", id: "in", type: "input.text", params: { text: "default" }, exposed: true }, { do: "add", id: "ai", type: "ai.text" }, { do: "add", id: "out", type: "output" }, { do: "connect", from: "in", fromPort: "text", to: "ai", toPort: "prompt" }, { do: "connect", from: "ai", fromPort: "text", to: "out", toPort: "text" });
  const ref = { id: "c", name: "Child", inputs: [{ id: "in", label: "In", type: "text" }], outputs: [{ id: "out:text", label: "Out", type: "text" }] };
  const parent = build({ do: "add", id: "t", type: "input.text", params: { text: "hi" } }, { do: "add", id: "s", type: "logic.workflow", params: { workflow: ref } }, { do: "add", id: "end", type: "ai.text" }, { do: "connect", from: "t", fromPort: "text", to: "s", toPort: "in" }, { do: "connect", from: "s", fromPort: "out:text", to: "end", toPort: "prompt" });
  const flat = await expandSubflows(parent, async () => child);
  expect(buildPlan(flat).map((n) => n.id)).toEqual(["t", "s/ai", "s/out", "end"]);
  await expect(expandSubflows({ nodes: [parent.nodes[1]!], edges: [] }, async () => ({ nodes: [parent.nodes[1]!], edges: [] }))).rejects.toThrow(/contains itself/);
});
