import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/server/db";
import { json, route } from "@/server/http";
import { addVersion, myWorkflow } from "@/server/workflows";

type P = { id: string };
const V = schema.version;
export const GET = route<P>(async ({ req, me, params }) => {
  await myWorkflow(params.id, me.id);
  const db = await getDb(), n = Number(new URL(req.url).searchParams.get("n"));
  if (n) { const [v] = await db.select().from(V).where(and(eq(V.workflowId, params.id), eq(V.number, n))).limit(1); return v ? json(v) : json({ error: "This version was not found." }, 404); }
  return json(await db.select({ number: V.number, name: V.name, by: V.by, createdAt: V.createdAt }).from(V).where(eq(V.workflowId, params.id)).orderBy(desc(V.number)).limit(100));
});
export const POST = route<P>(async ({ req, me, params }) => {
  const b = z.object({ name: z.string().trim().max(120).optional(), by: z.enum(["you", "agent"]).default("you") }).parse(await req.json()), w = await myWorkflow(params.id, me.id), v = await addVersion(w.id, w.graph, b.by, b.name || undefined);
  return json({ number: v.number }, 201);
});
