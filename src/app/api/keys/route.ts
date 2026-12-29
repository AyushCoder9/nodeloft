import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { newId } from "@/lib/id";
import { getDb, schema } from "@/server/db";
import { json, route } from "@/server/http";
import { PROVIDERS, seal } from "@/server/keys";
import { hashOf, Problem } from "@/server/problem";

const K = schema.apiKey, P = schema.providerKey;
export const GET = route(async ({ me }) => {
  const db = await getDb(), [api, own] = await Promise.all([db.select({ id: K.id, name: K.name, hint: K.hint, createdAt: K.createdAt, usedAt: K.usedAt }).from(K).where(eq(K.ownerId, me.id)), db.select({ provider: P.provider, hint: P.hint }).from(P).where(eq(P.ownerId, me.id))]);
  return json({ api, own });
});
const body = z.union([z.object({ name: z.string().trim().min(1).max(60) }), z.object({ provider: z.enum(PROVIDERS), key: z.string().trim().min(12).max(400) })]);
/** Asks the provider for its model list, which is free and proves that the key works. */
async function works(provider: (typeof PROVIDERS)[number], key: string) {
  const [url, headers] = provider === "google" ? ["https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { "x-goog-api-key": key }] : provider === "anthropic" ? ["https://api.anthropic.com/v1/models?limit=1", { "x-api-key": key, "anthropic-version": "2023-06-01" }] : ["https://api.openai.com/v1/models", { authorization: `Bearer ${key}` }];
  const r = await fetch(url as string, { headers: headers as Record<string, string>, signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (r && [400, 401, 403].includes(r.status)) throw new Problem(422, "The provider did not accept this key.", "Copy it again, without spaces.");
}
export const POST = route(async ({ req, me }) => {
  const b = body.parse(await req.json()), db = await getDb();
  if ("provider" in b) {
    if (process.env.AI_MODE !== "test") await works(b.provider, b.key);
    const set = { sealed: seal(b.key, me.id), hint: `…${b.key.slice(-4)}`, createdAt: new Date() };
    await db.insert(P).values({ ownerId: me.id, provider: b.provider, ...set }).onConflictDoUpdate({ target: [P.ownerId, P.provider], set });
    return json({ ok: true }, 201);
  }
  if (me.guest) throw new Problem(403, "Sign in to create API keys.");
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(K).where(eq(K.ownerId, me.id));
  if (n >= 20) throw new Problem(409, "You can have up to 20 keys.");
  const key = `nl_${newId(40)}`;
  await db.insert(K).values({ id: newId(), ownerId: me.id, name: b.name, hash: hashOf(key), hint: `…${key.slice(-4)}` });
  return json({ key }, 201);
});
export const DELETE = route(async ({ req, me }) => {
  const q = new URL(req.url).searchParams, db = await getDb();
  if (q.get("provider")) await db.delete(P).where(and(eq(P.ownerId, me.id), eq(P.provider, q.get("provider")!)));
  else await db.delete(K).where(and(eq(K.ownerId, me.id), eq(K.id, q.get("id") ?? "")));
  return json({ ok: true });
});
