import { eq, sql } from "drizzle-orm";
import { getWritable } from "workflow";
import type { PlanNode } from "@/engine/graph";
import { mergeOutputs, perItem } from "@/engine/schedule";
import type { NodeOutcome, NodeStatus, PortValues, RunEvent, RunStatus } from "@/engine/types";
import { RUNNERS } from "@/nodes/run";
import { INSTANT, runInstant } from "@/nodes/run/instant";
import { getDb, schema } from "../db";
import { Problem } from "../problem";
import type { Payer } from "../limits";
import { keyOf } from "./cache";

export interface Job { runId: string; who: Payer; workflowId?: string }

async function emit(...events: RunEvent[]) {
  const w = getWritable<RunEvent>().getWriter();
  try { for (const e of events) await w.write(e); } finally { w.releaseLock(); }
}

/** One statement per node, so nodes that finish together cannot overwrite each other. */
async function record(job: Job, id: string, outcome: NodeOutcome) {
  const db = await getDb();
  await db.update(schema.run).set({ results: sql`${schema.run.results} || ${JSON.stringify({ [id]: outcome })}::jsonb` }).where(eq(schema.run.id, job.runId));
}

export async function announce(job: Job, id: string, status: NodeStatus, outcome?: NodeOutcome) {
  "use step";
  const db = await getDb();
  if (outcome) await record(job, id, outcome);
  if (status === "waiting") await db.update(schema.run).set({ status: "waiting" }).where(eq(schema.run.id, job.runId));
  else await db.update(schema.run).set({ status: "running" }).where(sql`${schema.run.id} = ${job.runId} and ${schema.run.status} = 'waiting'`);
  await emit({ type: "node", node: id, status, outcome, at: Date.now() }, ...(status === "waiting" ? [{ type: "run" as const, status: "waiting" as const, at: Date.now() }] : []));
}

/** Runs one node, once per item when it follows a list. Problems become a failed outcome, never a crash. */
export async function runNode(job: Job, node: PlanNode, inputs: PortValues): Promise<NodeOutcome> {
  "use step";
  const startedAt = Date.now();
  if (INSTANT[node.type]) {
    const outcome = { ...runInstant(node.type, node.params, inputs), startedAt };
    await record(job, node.id, outcome);
    await emit({ type: "node", node: node.id, status: outcome.status, outcome, at: Date.now() });
    return outcome;
  }
  await emit({ type: "node", node: node.id, status: "running", at: startedAt });
  let outcome: NodeOutcome;
  const pending = new Map<number, string>();
  let flushing: Promise<void> = Promise.resolve(), timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => { timer = undefined; const events = [...pending].map(([item, text]): RunEvent => ({ type: "delta", node: node.id, item, text })); pending.clear(); flushing = flushing.then(() => (events.length ? emit(...events) : undefined)); return flushing; };
  try {
    const run = RUNNERS[node.type];
    if (!run) throw new Problem(422, `"${node.title}" cannot run on the server.`);
    const items = perItem(node, inputs), parts: Awaited<ReturnType<typeof run>>[] = [];
    const work = items.map((set, item) => () => run({ who: job.who, node, inputs: set, item, onDelta: (t) => { pending.set(item, (pending.get(item) ?? "") + t); timer ??= setTimeout(() => void flush(), 70); } }));
    await Promise.all(Array.from({ length: Math.min(3, work.length) }, async (_, lane) => { for (let i = lane; i < work.length; i += 3) parts[i] = await work[i]!(); }));
    outcome = { status: "done", outputs: mergeOutputs(parts.map((p) => p.outputs)), ms: Date.now() - startedAt, startedAt, tokens: parts.reduce((s, p) => s + (p.tokens ?? 0), 0) || undefined, model: parts[0]?.model, key: keyOf(node, inputs) };
  } catch (e) {
    if (!(e instanceof Problem)) console.error("node", node.type, e);
    outcome = { status: "failed", outputs: {}, error: e instanceof Problem ? e.message : "This node stopped unexpectedly.", hint: e instanceof Problem ? e.hint : "Run it again. If it keeps failing, change its settings.", ms: Date.now() - startedAt, startedAt };
  }
  clearTimeout(timer);
  await flush();
  const db = await getDb();
  await Promise.all([record(job, node.id, outcome), outcome.key ? db.insert(schema.nodeCache).values({ ownerId: job.who.id, key: outcome.key, outcome }).onConflictDoUpdate({ target: [schema.nodeCache.ownerId, schema.nodeCache.key], set: { outcome, createdAt: new Date() } }) : null]);
  await emit({ type: "node", node: node.id, status: outcome.status, outcome, at: Date.now() });
  return outcome;
}
// If the server disappears mid-step, try once more. Normal failures never throw.
runNode.maxRetries = 1;

export async function finishRun(job: Job, status: RunStatus) {
  "use step";
  await closeRun(job, status);
  await emit({ type: "run", status, at: Date.now() });
  await getWritable<RunEvent>().close();
}

/** Marks a run as ended and shows its results on the canvas. Does nothing if the run was already stopped. */
export async function closeRun(job: Job, status: RunStatus) {
  const db = await getDb(), r = schema.run;
  const [row] = await db.update(r).set({ status, endedAt: new Date() }).where(sql`${r.id} = ${job.runId} and ${r.endedAt} is null`).returning();
  if (row && job.workflowId && row.source !== "compare") await db.update(schema.workflow).set({ results: sql`${schema.workflow.results} || ${JSON.stringify(row.results)}::jsonb` }).where(eq(schema.workflow.id, job.workflowId));
}
