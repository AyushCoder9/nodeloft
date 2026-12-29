import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/server/db";
import { json, route } from "@/server/http";
import { Problem } from "@/server/problem";
import { myWorkflow, publish } from "@/server/workflows";

type P = { id: string };
export const GET = route<P>(async ({ me, params }) => { await myWorkflow(params.id, me.id); const db = await getDb(), [a] = await db.select().from(schema.app).where(eq(schema.app.workflowId, params.id)).limit(1); return json(a ? { slug: a.slug, name: a.name, description: a.description, visibility: a.visibility, version: a.version, live: a.live } : null); });
const body = z.object({ name: z.string().trim().min(2).max(80), description: z.string().trim().max(280).default(""), visibility: z.enum(["private", "link", "gallery"]) });
export const PUT = route<P>(async ({ req, me, params }) => {
  const b = body.parse(await req.json());
  if (b.visibility === "gallery" && me.guest) throw new Problem(403, "Sign in to publish to the gallery.", "Guests can still share by link.");
  if (b.visibility === "gallery" && /https?:\/\/|\bwww\./i.test(`${b.name} ${b.description}`)) throw new Problem(422, "Gallery names and descriptions cannot contain web addresses.");
  const a = await publish(me.id, params.id, b);
  return json({ slug: a.slug, version: a.version, visibility: a.visibility });
});
export const DELETE = route<P>(async ({ me, params }) => { const db = await getDb(); await db.update(schema.app).set({ live: false }).where(and(eq(schema.app.workflowId, params.id), eq(schema.app.ownerId, me.id))); return json({ ok: true }); });
