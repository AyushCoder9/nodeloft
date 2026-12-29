import { and, count, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { getRun, resumeHook, start } from "workflow/api";
import { buildPlan, expandSubflows } from "@/engine/graph";
import { runStatus } from "@/engine/schedule";
import type { Graph, NodeOutcome, RunEvent, RunStatus } from "@/engine/types";
import { newId } from "@/lib/id";
import { getDb, schema } from "./db";
import { settle } from "./engine/cache";
import { closeRun } from "./engine/steps";
import { approvalToken, runGraph } from "./engine/workflow";
import { Problem } from "./problem";
import { spend, type Payer } from "./limits";

export interface RunView { id: string; status: RunStatus; results: Record<string, NodeOutcome>; nodes: { id: string; title: string; type: string }[]; startedAt: string; endedAt: string | null; source: string }
type Row = typeof schema.run.$inferSelect;
export const view = (r: Row): RunView => ({ id: r.id, status: r.status, results: r.results, nodes: r.nodes, startedAt: r.startedAt.toISOString(), endedAt: r.endedAt?.toISOString() ?? null, source: r.source });

export interface StartOptions { who: Payer; graph: Graph; source: Row["source"]; workflowId?: string; appId?: string; targets?: string[]; known?: Record<string, NodeOutcome>; subflowOwner?: string }

/** Starts a run. When nothing needs new work, it answers at once without touching the engine. */
export async function startRun(o: StartOptions): Promise<RunView> {
  const db = await getDb(), r = schema.run, owner = o.subflowOwner ?? o.who.id;
  const load = async (id: string) => (await db.select({ graph: schema.workflow.graph }).from(schema.workflow).where(and(eq(schema.workflow.id, id), eq(schema.workflow.ownerId, owner))).limit(1))[0]?.graph ?? null;
  const plan = buildPlan(await expandSubflows(o.graph, load, o.workflowId ? [o.workflowId] : []), o.targets);
  if (plan.length > 150) throw new Problem(422, "This workflow is too large to run at once.", "Run a selected part of it.");
  const ready = await settle(plan, o.who.id, o.known ?? {}), left = plan.filter((n) => !ready[n.id]);
  const id = newId(16), base = { id, ownerId: o.who.id, workflowId: o.workflowId, appId: o.appId, source: o.source, nodes: plan.map((n) => ({ id: n.id, title: n.title, type: n.type })), results: ready };
  const job = { runId: id, who: { id: o.who.id, guest: o.who.guest, net: o.who.net }, workflowId: o.workflowId };

  if (!left.length) {
    const [row] = await db.insert(r).values({ ...base, status: "running" }).returning(), status = runStatus(ready);
    await closeRun(job, status);
    return { ...view(row!), status, endedAt: new Date().toISOString() };
  }
  const [busy] = await db.select({ n: count() }).from(r).where(and(eq(r.ownerId, o.who.id), eq(r.status, "running"), isNull(r.endedAt), gt(r.startedAt, new Date(Date.now() - 15 * 60_000))));
  if ((busy?.n ?? 0) >= 4) throw new Problem(429, "Four runs are already in progress.", "Wait for one to finish, or stop it.");
  await spend(o.who, "run");
  const [row] = await db.insert(r).values({ ...base, status: "running" }).returning();
  try {
    const engine = await start(runGraph, [job, plan, ready]);
    await db.update(r).set({ engineRun: engine.runId }).where(eq(r.id, id));
  } catch (e) { await closeRun(job, "failed"); throw e; }
  return view(row!);
}

export async function findRun(id: string, ownerId: string): Promise<Row> {
  const db = await getDb(), [row] = await db.select().from(schema.run).where(and(eq(schema.run.id, id), eq(schema.run.ownerId, ownerId))).limit(1);
  if (!row) throw new Problem(404, "This run was not found.");
  return row;
}

export async function stopRun(row: Row): Promise<RunView> {
  if (row.endedAt) return view(row);
  const db = await getDb(), now = Date.now();
  await closeRun({ runId: row.id, who: { id: row.ownerId, guest: false }, workflowId: row.workflowId ?? undefined }, "cancelled");
  if (row.engineRun) await getRun(row.engineRun).cancel().catch((e) => console.error("cancel", e));
  const [fresh] = await db.select().from(schema.run).where(eq(schema.run.id, row.id)).limit(1), v = view(fresh ?? row);
  for (const n of v.nodes) v.results[n.id] ??= { status: "cancelled", outputs: {}, ms: 0, startedAt: now };
  await db.update(schema.run).set({ results: v.results }).where(eq(schema.run.id, row.id));
  return v;
}

export async function answerApproval(row: Row, node: string, ok: boolean) {
  if (row.endedAt) throw new Problem(409, "This run has already ended.");
  await resumeHook(approvalToken(row.id, node), { ok }).catch(() => { throw new Problem(409, "This approval was already answered."); });
}

/** Live events as newline-separated JSON. `from` is how many the browser already has, so a refresh continues where it left off. */
export async function streamRun(row: Row, from: number, signal: AbortSignal): Promise<Response> {
  let engine = row.engineRun;
  for (let i = 0; !engine && !row.endedAt && i < 20; i++) { await new Promise((r) => setTimeout(r, 100)); engine = (await findRun(row.id, row.ownerId)).engineRun; }
  if (!engine) return new Response("", { headers: { "content-type": "application/x-ndjson" } });
  const source = getRun(engine).getReadable<RunEvent>({ startIndex: from }).getReader(), enc = new TextEncoder();
  let watch: ReturnType<typeof setInterval> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      const end = () => { clearInterval(watch); void source.cancel().catch(() => {}); try { c.close(); } catch { /* already closed */ } };
      signal.addEventListener("abort", end);
      // A stopped run never writes a last event, so check for that. The blank line also keeps the connection open.
      watch = setInterval(async () => {
        try { c.enqueue(enc.encode("\n")); const now = await findRun(row.id, row.ownerId); if (now.status === "cancelled") { c.enqueue(enc.encode(`${JSON.stringify({ type: "run", status: "cancelled", at: Date.now() })}\n`)); end(); } } catch { end(); }
      }, 4000);
      void (async () => { try { for (;;) { const { done, value } = await source.read(); if (done) break; c.enqueue(enc.encode(`${JSON.stringify(value)}\n`)); } } catch (e) { if (!signal.aborted) console.error("stream", e); } end(); })();
    },
    cancel() { clearInterval(watch); void source.cancel().catch(() => {}); },
  });
  return new Response(body, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}

export async function runsOf(workflowId: string, ownerId: string): Promise<RunView[]> {
  const db = await getDb();
  return (await db.select().from(schema.run).where(and(eq(schema.run.workflowId, workflowId), eq(schema.run.ownerId, ownerId))).orderBy(desc(schema.run.startedAt)).limit(40)).map(view);
}

/** Runs that lost their engine, for example after a crash, are closed so they never look busy for ever. */
export async function closeLostRuns() {
  const db = await getDb(), r = schema.run;
  return (await db.update(r).set({ status: "failed", endedAt: new Date(), error: "The run was interrupted." }).where(sql`${r.endedAt} is null and ${r.status} = 'running' and ${r.startedAt} < now() - interval '30 minutes'`).returning({ id: r.id })).length;
}
