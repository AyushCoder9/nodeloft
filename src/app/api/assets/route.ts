import { and, desc, eq, ilike, lt, type SQL } from "drizzle-orm";
import { z } from "zod";
import { startUpload } from "@/server/assets";
import { getDb, schema } from "@/server/db";
import { json, networkOf, route } from "@/server/http";
import { spend } from "@/server/limits";

const A = schema.asset;
export const GET = route(async ({ req, me }) => {
  const q = new URL(req.url).searchParams, kind = q.get("kind"), where: SQL[] = [eq(A.ownerId, me.id), eq(A.ready, true)];
  if (kind === "image" || kind === "video" || kind === "audio") where.push(eq(A.kind, kind));
  if (q.get("favorite")) where.push(eq(A.favorite, true));
  if (q.get("folder")) where.push(eq(A.folder, q.get("folder")!));
  if (q.get("q")) where.push(ilike(A.name, `%${q.get("q")!.replace(/[%_\\]/g, "\\$&").slice(0, 80)}%`));
  if (q.get("before")) where.push(lt(A.createdAt, new Date(q.get("before")!)));
  const db = await getDb();
  return json(await db.select({ id: A.id, kind: A.kind, name: A.name, bytes: A.bytes, width: A.width, height: A.height, seconds: A.seconds, hash: A.hash, source: A.source, madeWith: A.madeWith, folder: A.folder, favorite: A.favorite, createdAt: A.createdAt }).from(A).where(and(...where)).orderBy(desc(A.createdAt)).limit(60));
});
export const POST = route(async ({ req, me }) => {
  const f = z.object({ name: z.string().min(1).max(300), mime: z.string().max(100), size: z.number().int().positive() }).parse(await req.json()), who = { id: me.id, guest: me.guest, net: networkOf(req) };
  await spend(who, "upload");
  return json(await startUpload(who, f), 201);
});
