import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "./db";
import { Problem } from "./problem";

export type Metric = "text" | "agent" | "image" | "speech" | "transcribe" | "run" | "upload";
/** Free allowance per person and day. Using your own key does not count. */
export const DAILY: Record<Metric, { guest: number; user: number; label: string }> = {
  text: { guest: 60, user: 300, label: "AI text answers" }, agent: { guest: 12, user: 60, label: "agent requests" }, image: { guest: 6, user: 25, label: "images" },
  speech: { guest: 4, user: 20, label: "speech clips" }, transcribe: { guest: 4, user: 20, label: "transcripts" }, run: { guest: 120, user: 600, label: "runs" }, upload: { guest: 30, user: 200, label: "uploads" },
};
/** Whole-site stops, set below what the free plans allow. Cloudflare counts "neurons" and gives 10,000 a day. */
export const SITE = { neurons: 8500, text: Number(process.env.SITE_TEXT_PER_DAY ?? 1200), speech: Number(process.env.SITE_SPEECH_PER_DAY ?? 80) };
export const NEURONS = { "flux-1-schnell": 60, "flux-2-klein": 115, transcribe: 50, text: 90, agent: 550 } as const;

const today = sql`to_char(now() at time zone 'utc', 'YYYY-MM-DD')`;

/** Adds to a counter only if it stays within the limit. One statement, so parallel requests cannot slip past. */
async function add(scope: string, metric: string, amount: number, limit: number): Promise<boolean> {
  if (amount > limit) return false;
  const db = await getDb(), u = schema.usage;
  const rows = await db.insert(u).values({ scope, metric, day: today as unknown as string, used: amount })
    .onConflictDoUpdate({ target: [u.scope, u.metric, u.day], set: { used: sql`${u.used} + ${amount}` }, setWhere: sql`${u.used} + ${amount} <= ${limit}` }).returning({ used: u.used });
  return rows.length > 0;
}

export interface Payer { id: string; guest: boolean; net?: string }

export async function spend(who: Payer, metric: Metric | null, site?: { metric: keyof typeof SITE; amount: number }) {
  if (metric) await spendOwn(who, metric);
  if (site && !(await add("site", site.metric, site.amount, SITE[site.metric]))) throw new Problem(429, "Nodeloft has used today's free AI allowance.", "Templates still open with saved results. Add your own key in Settings to keep creating.", { limit: "site" });
}
async function spendOwn(who: Payer, metric: Metric) {
  const d = DAILY[metric], limit = who.guest ? d.guest : d.user;
  if (!(await add(who.id, metric, 1, limit))) {
    throw new Problem(429, `You have used today's ${limit} free ${d.label}.`, who.guest ? "Sign in for a higher limit, or add your own key in Settings." : "Add your own key in Settings, or come back tomorrow.", { limit: metric });
  }
  // Several guests on one network share a wider limit, so new guest sessions do not reset it.
  if (who.guest && who.net && !(await add(`net:${who.net}`, metric, 1, d.guest * 4))) throw new Problem(429, `Today's free ${d.label} for this network are used up.`, "Sign in, or add your own key in Settings.", { limit: metric });
}

export async function usageToday(id: string): Promise<Partial<Record<Metric, number>>> {
  const db = await getDb(), rows = await db.select().from(schema.usage).where(and(eq(schema.usage.scope, id), eq(schema.usage.day, today)));
  return Object.fromEntries(rows.map((r) => [r.metric, r.used]));
}
export { add as addToCounter };
