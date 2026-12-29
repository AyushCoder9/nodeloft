import { and, eq, inArray } from "drizzle-orm";
import { getDef, isMedia } from "@/nodes/defs";
import { INSTANT, runInstant } from "@/nodes/run/instant";
import type { PlanNode } from "@/engine/graph";
import { gatherInputs } from "@/engine/schedule";
import type { NodeOutcome, PortValues, Value } from "@/engine/types";
import { getDb, schema } from "../db";
import { hashOf } from "../problem";
import { isSample } from "../samples";

const stable = (v: unknown): string => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const content = (v: Value) => (isMedia(v) ? `${v.t}:${v.hash}` : v.t === "text" ? `t:${v.text}` : `d:${stable(v.json)}`);

/**
 * The fingerprint of a node's work: what it is, how it is set and what it receives.
 * It uses the content of the inputs, not where they came from, so an upstream
 * node that produces the same result again changes nothing after it.
 */
export function keyOf(node: PlanNode, inputs: PortValues): string {
  const wired = new Set(Object.keys(inputs)), params = Object.fromEntries(Object.entries(node.params).filter(([k]) => !wired.has(k)));
  return hashOf(stable({ t: node.type, v: getDef(node.type)?.version, p: params, r: node.roll, i: Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, v.map(content)])) }));
}

/** Resolves everything that needs no new work, in as few database calls as the graph has levels. */
export async function settle(plan: PlanNode[], ownerId: string, known: Record<string, NodeOutcome>): Promise<Record<string, NodeOutcome>> {
  const ready: Record<string, NodeOutcome> = {}, tried = new Set<string>(), db = await getDb();
  const byKey = new Map(Object.values(known).filter((o) => o.key && (o.status === "done" || o.status === "cached")).map((o) => [o.key!, o]));
  for (;;) {
    const wave = plan.filter((n) => !ready[n.id] && !tried.has(n.id) && n.wires.every((w) => ready[w.from]));
    if (!wave.length) return ready;
    const look: { node: PlanNode; key: string }[] = [];
    for (const node of wave) {
      tried.add(node.id);
      if (node.type === "logic.approval") continue;
      const got = gatherInputs(node, ready);
      if ("skip" in got) ready[node.id] = { status: "skipped", outputs: {}, error: got.skip, ...(got.skip.startsWith("An earlier") && { hint: "Fix the failed node and run again." }) };
      else if (INSTANT[node.type]) ready[node.id] = runInstant(node.type, node.params, got.inputs);
      // Web pages change, so they are only reused for ten minutes.
      else look.push({ node, key: keyOf(node, got.inputs) });
    }
    if (!look.length) continue;
    const missing = look.filter((l) => !byKey.has(l.key)).map((l) => l.key), c = schema.nodeCache;
    if (missing.length) for (const r of await db.select().from(c).where(and(eq(c.ownerId, ownerId), inArray(c.key, missing)))) byKey.set(r.key, r.outcome);
    const hits = look.filter((l) => byKey.has(l.key)), files = hits.flatMap((l) => Object.values(byKey.get(l.key)!.outputs).flat().filter(isMedia).map((v) => v.asset));
    const alive = new Set(files.length ? (await db.select({ id: schema.asset.id }).from(schema.asset).where(inArray(schema.asset.id, files))).map((a) => a.id) : []);
    for (const { node, key } of hits) {
      const o = byKey.get(key)!;
      if (node.type === "input.web" && Date.now() - (o.startedAt ?? 0) > 600_000) continue;
      if (Object.values(o.outputs).flat().every((v) => !isMedia(v) || isSample(v.asset) || alive.has(v.asset))) ready[node.id] = { ...o, status: "cached", key };
    }
  }
}
