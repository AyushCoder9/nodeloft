import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { finishUpload, removeAssets } from "@/server/assets";
import { getDb, schema } from "@/server/db";
import { json, route } from "@/server/http";

export const maxDuration = 60;
type P = { id: string };
/** Which workflows use this file. */
export const GET = route<P>(async ({ me, params }) => { const db = await getDb(), W = schema.workflow; return json(await db.select({ id: W.id, name: W.name }).from(W).where(and(eq(W.ownerId, me.id), sql`(${W.graph}::text like ${`%"${params.id}"%`} or ${W.results}::text like ${`%"${params.id}"%`})`)).limit(20)); });
export const POST = route<P>(async ({ me, params }) => { const a = await finishUpload(me, params.id); return json({ id: a.id, kind: a.kind, name: a.name, hash: a.hash, width: a.width, height: a.height }); });
export const PATCH = route<P>(async ({ req, me, params }) => {
  const b = z.object({ name: z.string().trim().min(1).max(200).optional(), favorite: z.boolean().optional(), folder: z.string().trim().max(60).nullable().optional() }).parse(await req.json()), db = await getDb();
  await db.update(schema.asset).set({ ...b, ...(b.folder === "" && { folder: null }) }).where(and(eq(schema.asset.id, params.id), eq(schema.asset.ownerId, me.id)));
  return json({ ok: true });
});
export const DELETE = route<P>(async ({ me, params }) => { await removeAssets(params.id.split(",").slice(0, 100), me.id); return json({ ok: true }); });
