import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { env } from "@/server/env";
import { json } from "@/server/http";
import { resultsKind } from "@/templates/results";

export const dynamic = "force-dynamic";
/** Shows which parts are connected. Never shows values. */
export async function GET() {
  const t = Date.now(), database = await getDb().then((db) => db.execute(sql`select 1`)).then(() => true, () => false);
  const parts = { database, storage: Boolean(env.r2) || !env.onVercel, textAi: Boolean(env.googleAi) || env.testAi, imageAi: Boolean(env.cloudflare) || env.testAi, login: { guest: true, github: Boolean(env.github), google: Boolean(env.google) }, templates: resultsKind, testMode: env.testAi };
  return json({ ok: database && parts.storage && parts.textAi && parts.imageAi, databaseMs: Date.now() - t, ...parts }, database ? 200 : 503, { "cache-control": "no-store" });
}
