import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { workflowInterface } from "@/nodes/defs";
import { getDb, schema } from "@/server/db";
import { json, route } from "@/server/http";
import { graphSchema } from "@/server/graph-input";
import { createWorkflow } from "@/server/workflows";

const body = z.object({ template: z.string().max(60).optional(), name: z.string().trim().min(1).max(120).optional(), graph: graphSchema.optional() });
export const POST = route(async ({ req, me }) => json({ id: (await createWorkflow(me.id, body.parse(await req.json()))).id }, 201));
/** Names and interfaces, for choosing a sub-workflow. */
export const GET = route(async ({ me }) => {
  const db = await getDb(), W = schema.workflow, strip = ({ id, label, type }: { id: string; label: string; type: string }) => ({ id, label, type });
  return json((await db.select({ id: W.id, name: W.name, graph: W.graph }).from(W).where(eq(W.ownerId, me.id)).orderBy(desc(W.updatedAt)).limit(100)).map((w) => { const io = workflowInterface(w.graph); return { id: w.id, name: w.name, inputs: io.inputs.map(strip), outputs: io.outputs.map(strip) }; }));
});
