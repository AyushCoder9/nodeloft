import { and, desc, eq, inArray, max, sql } from "drizzle-orm";
import { checkGraph, expandSubflows, GraphError } from "@/engine/graph";
import { applyPatch, type GraphPatch } from "@/engine/commands";
import { EMPTY_GRAPH, type Graph, type NodeOutcome, type Value } from "@/engine/types";
import { getDef, isMedia, workflowInterface } from "@/nodes/defs";
import { newId } from "@/lib/id";
import { templateById } from "@/templates";
import { templateResults } from "@/templates/results";
import { checkRoom, mayRead, saveResult, toValue } from "./assets";
import { getDb, schema } from "./db";
import type { Payer } from "./limits";
import { fetchPublic } from "./net";
import { Problem } from "./problem";

const W = schema.workflow, V = schema.version, A = schema.app;
export type WorkflowRow = typeof W.$inferSelect;
export type AppRow = typeof A.$inferSelect;

export async function myWorkflow(id: string, owner: string): Promise<WorkflowRow> {
  const db = await getDb(), [row] = await db.select().from(W).where(and(eq(W.id, id), eq(W.ownerId, owner))).limit(1);
  if (!row) throw new Problem(404, "This workflow was not found.");
  return row;
}

export async function createWorkflow(owner: string, o: { template?: string; name?: string; graph?: Graph; results?: Record<string, NodeOutcome>; remixOf?: string } = {}): Promise<WorkflowRow> {
  const t = o.template ? templateById(o.template) : undefined, db = await getDb();
  if (o.template && !t) throw new Problem(404, "This template does not exist.");
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(W).where(eq(W.ownerId, owner));
  if (n >= 300) throw new Problem(409, "You have reached 300 workflows.", "Delete some you no longer need.");
  const graph = o.graph ?? t?.graph ?? EMPTY_GRAPH, results = o.results ?? (t ? templateResults(t.id) : {}), id = newId();
  const [row] = await db.insert(W).values({ id, ownerId: owner, name: (o.name ?? t?.name ?? "Untitled workflow").slice(0, 120), graph, results, template: t?.id, remixOf: o.remixOf }).returning();
  await addVersion(id, graph, "auto", "Start");
  return row!;
}

export async function addVersion(workflowId: string, graph: Graph, by: "you" | "agent" | "auto" | "publish", name?: string) {
  const db = await getDb(), next = sql`(select coalesce(max(${V.number}), 0) + 1 from ${V} where ${V.workflowId} = ${workflowId})`;
  const [row] = await db.insert(V).values({ id: newId(), workflowId, number: next as unknown as number, graph, by, name: name?.slice(0, 120) }).returning();
  // Keep every named version and the last 60 automatic ones.
  await db.execute(sql`delete from ${V} where ${V.workflowId} = ${workflowId} and ${V.by} = 'auto' and ${V.number} <= ${(row!.number as number) - 60}`);
  return row!;
}

/** Saves a small change. When the workflow was changed elsewhere, the change is applied on top and the merged graph is returned. */
export async function savePatch(id: string, owner: string, base: number, patch: GraphPatch): Promise<{ rev: number; merged?: Graph }> {
  const db = await getDb();
  for (let i = 0; i < 4; i++) {
    const row = await myWorkflow(id, owner), graph = applyPatch(row.graph, patch);
    if (graph.nodes.length > 300) throw new Problem(422, "A workflow can have up to 300 nodes.");
    const done = await db.update(W).set({ graph, rev: row.rev + 1, updatedAt: new Date() }).where(and(eq(W.id, id), eq(W.rev, row.rev))).returning({ rev: W.rev });
    if (!done.length) continue;
    const [last] = await db.select({ at: max(V.createdAt) }).from(V).where(eq(V.workflowId, id));
    if (!last?.at || Date.now() - last.at.getTime() > 5 * 60_000) await addVersion(id, graph, "auto");
    return { rev: row.rev + 1, ...(row.rev !== base && { merged: graph }) };
  }
  throw new Problem(409, "This workflow is being changed somewhere else.", "Reload the page to see the latest version.");
}

const mediaIn = (graph: Graph, results: Record<string, NodeOutcome>) => [
  ...graph.nodes.flatMap((n) => { const a = n.params.asset as { asset?: string } | null; return a?.asset ? [a.asset] : []; }), ...Object.values(results).flatMap((r) => Object.values(r.outputs).flat().filter(isMedia).map((v) => v.asset))];

/** Freezes the current graph as an app. Later edits change nothing until it is published again. */
export async function publish(owner: string, id: string, o: { name: string; description: string; visibility: AppRow["visibility"] }): Promise<AppRow> {
  const row = await myWorkflow(id, owner), db = await getDb();
  const graph = await expandSubflows(row.graph, async (sub) => (await myWorkflow(sub, owner).catch(() => null))?.graph ?? null, [id]);
  const errors = checkGraph(graph).filter((i) => i.level === "error" && i.code !== "needs_file");
  if (errors.length) throw new GraphError(errors);
  const io = workflowInterface(graph);
  if (!io.outputs.length) throw new Problem(422, "Add a Result node first, so people can see what the workflow makes.");
  const keep = new Set(graph.nodes.map((n) => n.id)), results = Object.fromEntries(Object.entries(row.results).filter(([k, v]) => keep.has(k) && (v.status === "done" || v.status === "cached")));
  const cover = io.outputs.flatMap((x) => results[x.node.id]?.outputs[x.id.split(":")[1]!] ?? []).find((v) => v.t === "image");
  const media = mediaIn(graph, results).filter((a) => !a.startsWith("tpl_"));
  if (media.length && o.visibility !== "private") await db.update(schema.asset).set({ public: true, expiresAt: null }).where(and(inArray(schema.asset.id, media), eq(schema.asset.ownerId, owner)));
  const slug = `${o.name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "app"}-${newId(5)}`;
  const set = { name: o.name, description: o.description, visibility: o.visibility, graph, results, cover: cover && isMedia(cover) ? cover.asset : null, live: true, updatedAt: new Date() };
  const [app] = await db.insert(A).values({ id: newId(), workflowId: id, ownerId: owner, slug, ...set }).onConflictDoUpdate({ target: A.workflowId, set: { ...set, version: sql`${A.version} + 1` } }).returning();
  await addVersion(id, row.graph, "publish", `Published v${app!.version}`);
  return app!;
}

export async function findApp(slug: string, viewer?: string): Promise<AppRow> {
  const db = await getDb(), [app] = await db.select().from(A).where(eq(A.slug, slug)).limit(1);
  if (!app || ((!app.live || app.hidden || app.visibility === "private") && app.ownerId !== viewer)) throw new Problem(404, "This app was not found or is no longer shared.");
  return app;
}

/** Puts the visitor's answers into the app's input nodes. The API may also send public file addresses. */
export async function withInputs(app: AppRow, who: Payer, inputs: Record<string, unknown>): Promise<Graph> {
  const io = workflowInterface(app.graph), byName = new Map(io.inputs.flatMap((q) => [[q.id, q], [q.label.toLowerCase(), q]] as const)), set = new Map<string, unknown>();
  for (const [name, value] of Object.entries(inputs)) {
    const q = byName.get(name) ?? byName.get(name.toLowerCase());
    if (!q) throw new Problem(422, `There is no input called "${name}".`, `Available: ${io.inputs.map((x) => x.label).join(", ")}.`);
    if (q.type === "text") { if (typeof value !== "string") throw new Problem(422, `"${q.label}" must be text.`); set.set(q.id, { [q.node.type === "input.web" ? "url" : "text"]: value.trim().slice(0, 20_000) }); continue; }
    let v: Value | undefined;
    // The file saved with the app may always be used again.
    if ((value as { asset?: string } | null)?.asset && (value as { asset: string }).asset === (q.node.params.asset as { asset?: string } | null)?.asset) continue;
    if (typeof value === "string" && /^https?:\/\//.test(value)) { await checkRoom(who, 1); const f = await fetchPublic(value, { maxBytes: 20_000_000, timeout: 20_000 }); v = await saveResult(who, f.body, f.type.split(";")[0]!, { name: q.label }).catch(() => undefined); }
    else { const ref = typeof value === "string" ? value : (value as { asset?: string } | null)?.asset; if (ref) { const row = await mayRead(ref, who.id); if (row) v = toValue(row); } }
    if (!v || v.t !== q.type) throw new Problem(422, `"${q.label}" needs ${q.type === "image" ? "an image" : `a file (${q.type})`}.`);
    set.set(q.id, { asset: v });
  }
  return { ...app.graph, nodes: app.graph.nodes.map((n) => (set.has(n.id) ? { ...n, params: { ...n.params, ...(set.get(n.id) as object) } } : n)) };
}

/** Only the results people should see, in the order they sit on the canvas. */
export function finalResults(graph: Graph, results: Record<string, NodeOutcome>) {
  return workflowInterface(graph).outputs.map((o) => ({ id: o.id, label: o.label, type: o.type, values: results[o.node.id]?.outputs[o.id.split(":")[1]!] ?? [], status: results[o.node.id]?.status ?? null, error: results[o.node.id]?.error }));
}

export async function galleryApps(limit = 60) {
  const db = await getDb();
  return db.select({ slug: A.slug, name: A.name, description: A.description, cover: A.cover, remixes: A.remixes, runs: A.runs, graph: A.graph, results: A.results, author: schema.user.name }).from(A).innerJoin(schema.user, eq(schema.user.id, A.ownerId))
    .where(and(eq(A.visibility, "gallery"), eq(A.live, true), eq(A.hidden, false))).orderBy(desc(sql`${A.remixes} * 3 + ${A.runs}`), desc(A.updatedAt)).limit(limit);
}
export { getDef };

export async function listWorkflows(owner: string, limit = 200) {
  const db = await getDb();
  return (await db.select({ id: W.id, name: W.name, updatedAt: W.updatedAt, graph: W.graph, results: W.results, app: A.slug, live: A.live }).from(W).leftJoin(A, eq(A.workflowId, W.id)).where(eq(W.ownerId, owner)).orderBy(desc(W.updatedAt)).limit(limit))
    // Cards only need pictures, so long text results stay on the server.
    .map(({ live, updatedAt, results, graph, ...w }) => ({ ...w, updatedAt: updatedAt.toISOString(), app: live ? w.app : null, graph: { nodes: graph.nodes.map((n) => ({ ...n, params: n.params.asset ? { asset: n.params.asset } : n.type === "logic.workflow" ? n.params : {} })), edges: graph.edges }, results: Object.fromEntries(Object.entries(results).filter(([, r]) => Object.values(r.outputs).flat().some((v) => v.t === "image")).map(([k, r]) => [k, { status: r.status, outputs: { image: [Object.values(r.outputs).flat().find((v) => v.t === "image")!] } }])) }));
}
