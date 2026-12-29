import { eq } from "drizzle-orm";
import { removeAssets } from "@/server/assets";
import { getDb, schema } from "@/server/db";
import { json, route } from "@/server/http";

export const GET = route(async ({ me }) => {
  const db = await getDb(), [workflows, assets, apps] = await Promise.all([db.select().from(schema.workflow).where(eq(schema.workflow.ownerId, me.id)), db.select({ id: schema.asset.id, name: schema.asset.name, kind: schema.asset.kind, createdAt: schema.asset.createdAt }).from(schema.asset).where(eq(schema.asset.ownerId, me.id)), db.select().from(schema.app).where(eq(schema.app.ownerId, me.id))]);
  return json({ account: { name: me.name, email: me.guest ? null : me.email }, workflows, assets, apps }, 200, { "content-disposition": 'attachment; filename="nodeloft-export.json"' });
});
/** Deletes the account, its files and everything it made. */
export const DELETE = route(async ({ me }) => {
  const db = await getDb();
  for (;;) { const ids = (await db.select({ id: schema.asset.id }).from(schema.asset).where(eq(schema.asset.ownerId, me.id)).limit(100)).map((a) => a.id); if (!ids.length) break; await removeAssets(ids, me.id); }
  await db.delete(schema.user).where(eq(schema.user.id, me.id));
  return json({ ok: true });
});
