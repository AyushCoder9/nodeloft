import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/server/db";
import { json, networkOf, route } from "@/server/http";
import { startRun } from "@/server/runs";
import { createWorkflow, findApp, withInputs } from "@/server/workflows";

export const maxDuration = 60;
const body = z.discriminatedUnion("do", [z.object({ do: z.literal("run"), inputs: z.record(z.string(), z.unknown()) }), z.object({ do: z.literal("remix") }), z.object({ do: z.literal("report"), reason: z.string().trim().min(3).max(500) })]);
export const POST = route<{ slug: string }>(async ({ req, me, params }) => {
  const b = body.parse(await req.json()), app = await findApp(params.slug, me.id), db = await getDb(), A = schema.app;
  if (b.do === "run") {
    const who = { id: me.id, guest: me.guest, net: networkOf(req) }, run = await startRun({ who, graph: await withInputs(app, who, b.inputs), appId: app.id, source: "app", known: app.results });
    await db.update(A).set({ runs: sql`${A.runs} + 1` }).where(eq(A.id, app.id));
    return json(run, 201);
  }
  if (b.do === "remix") {
    const w = await createWorkflow(me.id, { name: app.name, graph: app.graph, results: app.results, remixOf: app.id });
    if (app.ownerId !== me.id) await db.update(A).set({ remixes: sql`${A.remixes} + 1` }).where(eq(A.id, app.id));
    return json({ id: w.id }, 201);
  }
  await db.insert(schema.report).values({ appId: app.id, userId: me.id, reason: b.reason }).onConflictDoNothing();
  // Three different people are enough to hide something until it is reviewed.
  await db.update(A).set({ hidden: true }).where(sql`${A.id} = ${app.id} and (select count(*) from ${schema.report} r join ${schema.user} u on u.id = r.user_id where r.app_id = ${app.id} and not coalesce(u.is_anonymous, false)) >= 3`);
  return json({ ok: true });
});
