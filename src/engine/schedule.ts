import type { PlanNode } from "./graph";
import type { NodeOutcome, PortValues, RunStatus, Value } from "./types";

export const MAX_ITEMS = 12;

/** What each wired port receives, or why the node should not run. */
export function gatherInputs(node: PlanNode, results: Record<string, NodeOutcome>): { inputs: PortValues } | { skip: string } {
  const inputs: PortValues = {};
  for (const w of node.wires) {
    const from = results[w.from];
    if (!from || from.status === "failed" || from.status === "cancelled" || (from.status === "skipped" && from.hint)) return { skip: "An earlier node failed." };
    (inputs[w.port] ??= []).push(...(from.outputs[w.fromPort] ?? []));
  }
  // A branch that was not taken delivers nothing. The node is skipped only when a needed port gets nothing.
  const empty = Object.entries(inputs).filter(([, v]) => v.length === 0).map(([k]) => k);
  if (empty.length) {
    const needed = empty.some((k) => node.inputs.find((q) => q.id === k)?.required);
    if (needed || empty.length === Object.keys(inputs).length) return { skip: "This branch was not taken." };
    for (const k of empty) delete inputs[k];
  }
  return { inputs };
}

/** Splits inputs into one set per item, so a node after a list runs once for each. */
export function perItem(node: PlanNode, inputs: PortValues): PortValues[] {
  const single = Object.keys(inputs).filter((k) => !node.inputs.find((q) => q.id === k)?.multiple);
  const n = Math.min(MAX_ITEMS, Math.max(1, ...single.map((k) => inputs[k]!.length)));
  return Array.from({ length: n }, (_, i) =>
    Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, single.includes(k) ? [v[Math.min(i, v.length - 1)] as Value] : v])));
}

export const mergeOutputs = (parts: PortValues[]): PortValues => {
  const all: PortValues = {};
  for (const part of parts) for (const [k, v] of Object.entries(part)) (all[k] ??= []).push(...v);
  return all;
};

export function runStatus(results: Record<string, NodeOutcome>): RunStatus {
  const s = Object.values(results).map((r) => r.status);
  if (s.includes("cancelled")) return "cancelled";
  if (!s.includes("failed")) return "done";
  return s.some((x) => x === "done" || x === "cached") ? "partial" : "failed";
}

/**
 * Runs a plan. Each node starts the moment its own inputs are ready, so a slow
 * branch never holds up a fast one. Contains no clocks or randomness, which lets
 * the same code run in tests and inside a durable workflow.
 */
export async function schedule(
  plan: PlanNode[],
  exec: (node: PlanNode, inputs: PortValues) => Promise<NodeOutcome>,
  options: { ready?: Record<string, NodeOutcome>; atOnce?: number; onSkip?: (node: PlanNode, outcome: NodeOutcome) => Promise<void> | void } = {},
): Promise<Record<string, NodeOutcome>> {
  const results: Record<string, NodeOutcome> = { ...options.ready }, started = new Map<string, Promise<void>>();
  let free = options.atOnce ?? 4;
  const queue: (() => void)[] = [];
  const take = () => (free > 0 ? (free--, Promise.resolve()) : new Promise<void>((go) => queue.push(go)));
  const give = () => { const go = queue.shift(); if (go) go(); else free++; };

  for (const node of plan) {
    if (results[node.id]) { started.set(node.id, Promise.resolve()); continue; }
    const needs = [...new Set(node.wires.map((w) => w.from))].map((id) => started.get(id)!);
    started.set(node.id, (async () => {
      await Promise.all(needs);
      const got = gatherInputs(node, results);
      if ("skip" in got) {
        const outcome: NodeOutcome = { status: "skipped", outputs: {}, error: got.skip };
        // A failure upstream must also stop what comes after this node.
        if (got.skip.startsWith("An earlier")) outcome.hint = "Fix the failed node and run again.";
        results[node.id] = outcome;
        await options.onSkip?.(node, outcome);
        return;
      }
      await take();
      try { results[node.id] = await exec(node, got.inputs); } finally { give(); }
    })());
  }
  await Promise.all(started.values());
  return results;
}
