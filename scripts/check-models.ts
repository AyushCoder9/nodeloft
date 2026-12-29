/** Calls every free model once, because providers retire models often. Run weekly by CI. */
import { MODELS } from "@/ai/models";
import { askText, makeImage } from "@/server/ai";
import { getDb, schema } from "@/server/db";
const who = { id: "models", guest: false }, db = await getDb();
await db.insert(schema.user).values({ id: "models", name: "Models", email: "models@nodeloft.invalid" }).onConflictDoNothing();
let bad = 0;
for (const m of MODELS.filter((x) => x.access === "free")) {
  const t = Date.now();
  try { const r = m.family === "text" ? (await askText(who, { model: m.id, prompt: "Reply with OK.", maxTokens: 400 })).text.trim().slice(0, 20) : `${Math.round((await makeImage(who, { model: m.id, prompt: "A red paper boat", ratio: "1:1" })).bytes.length / 1024)} KB`; console.log(`ok   ${m.id}: ${r} (${Date.now() - t} ms)`); } catch (e) { bad++; console.log(`FAIL ${m.id}: ${e instanceof Error ? e.message : e}`); }
}
process.exit(bad ? 1 : 0);
