import { sql } from "drizzle-orm";
import { sweepExpired } from "@/server/assets";
import { getDb } from "@/server/db";
import { env } from "@/server/env";
import { json } from "@/server/http";
import { closeLostRuns } from "@/server/runs";

export const maxDuration = 60;
/** Once a day: removes guest files, old run details and stale counters, which keeps the free database small. */
export async function GET(req: Request) {
  if (!env.cronSecret || req.headers.get("authorization") !== `Bearer ${env.cronSecret}`) return json({ error: "Not allowed." }, 401);
  const db = await getDb();
  let files = 0;
  for (let i = 0; i < 5; i++) { const n = await sweepExpired(); files += n; if (n < 300) break; }
  const lost = await closeLostRuns();
  for (const q of [sql`delete from run where started_at < now() - interval '30 days'`, sql`delete from node_cache where created_at < now() - interval '30 days'`, sql`delete from usage_counter where day < to_char(now() - interval '3 days', 'YYYY-MM-DD')`, sql`delete from verification where expires_at < now()`,
    sql`delete from "user" u where u.is_anonymous and u.updated_at < now() - interval '14 days' and not exists (select 1 from session s where s.user_id = u.id and s.updated_at > now() - interval '14 days')`]) await db.execute(q);
  return json({ ok: true, files, lost });
}
