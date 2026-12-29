import { and, eq } from "drizzle-orm";
import { KINDS } from "@/server/assets";
import { getDb, schema } from "@/server/db";
import { json, route } from "@/server/http";
import { Problem } from "@/server/problem";
import { storage } from "@/server/storage";

/** Receives uploads when files are kept on this computer. In production the browser sends them straight to R2. */
export const PUT = route<{ key: string[] }>(async ({ req, me, params }) => {
  if (!storage.isLocal) throw new Problem(404, "Not found.");
  const key = params.key.join("/"), db = await getDb(), [a] = await db.select().from(schema.asset).where(and(eq(schema.asset.fileKey, key), eq(schema.asset.ownerId, me.id), eq(schema.asset.ready, false))).limit(1);
  if (!a) throw new Problem(404, "This upload was not found.");
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > KINDS[a.kind].max) throw new Problem(413, "This file is too large.");
  await storage.put(key, bytes, a.mime);
  return json({ ok: true });
});
