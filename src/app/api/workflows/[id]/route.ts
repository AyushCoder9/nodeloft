import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { GraphPatch } from "@/engine/commands";
import { getDb, schema } from "@/server/db";
import { json, route } from "@/server/http";
import { graphSchema, patchSchema } from "@/server/graph-input";
import { createWorkflow, myWorkflow, savePatch } from "@/server/workflows";

type P = { id: string };
export const GET = route<P>(async ({ me, params }) => { const w = await myWorkflow(params.id, me.id); return json({ id: w.id, name: w.name, graph: w.graph, rev: w.rev, results: w.results }); });
const body = z.object({ name: z.string().trim().min(1).max(120).optional(), rev: z.number().int().optional(), patch: patchSchema.optional(), copy: z.literal(true).optional() });
export const PATCH = route<P>(async ({ req, me, params }) => {
  const b = body.parse(await req.json()), db = await getDb();
  if (b.copy) { const w = await myWorkflow(params.id, me.id); return json({ id: (await createWorkflow(me.id, { name: `${w.name} copy`, graph: w.graph, results: w.results })).id }, 201); }
  if (b.name) await db.update(schema.workflow).set({ name: b.name, updatedAt: new Date() }).where(and(eq(schema.workflow.id, params.id), eq(schema.workflow.ownerId, me.id)));
  if (!b.patch) return json({ ok: true });
  const { nodes, edges } = graphSchema.parse({ nodes: b.patch.nodes, edges: b.patch.edges });
  return json(await savePatch(params.id, me.id, b.rev ?? 0, { ...b.patch, nodes, edges } as GraphPatch));
});
export const DELETE = route<P>(async ({ me, params }) => { await myWorkflow(params.id, me.id); const db = await getDb(); await db.delete(schema.workflow).where(eq(schema.workflow.id, params.id)); return json({ ok: true }); });
