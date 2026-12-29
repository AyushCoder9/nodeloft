import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { workflowInterface } from "@/nodes/defs";
import { getDb, schema } from "@/server/db";
import { asResponse, json, networkOf, ownerOfKey } from "@/server/http";
import { startRun } from "@/server/runs";
import { env } from "@/server/env";
import { findApp, finalResults, withInputs } from "@/server/workflows";

export const maxDuration = 60;
type C = { params: Promise<{ slug: string }> };
/** What the app needs and returns. */
export async function GET(req: Request, { params }: C) {
  try { const me = await ownerOfKey(req), app = await findApp((await params).slug, me.id), io = workflowInterface(app.graph); return json({ app: app.slug, name: app.name, description: app.description, version: app.version, inputs: io.inputs.map((q) => ({ name: q.label, id: q.id, type: q.type })), results: io.outputs.map((q) => ({ name: q.label, id: q.id, type: q.type })) }); } catch (e) { return asResponse(e); }
}
/** Starts a run. Answers at once; poll or stream the run for its results. */
export async function POST(req: Request, { params }: C) {
  try {
    const me = await ownerOfKey(req), app = await findApp((await params).slug, me.id), { inputs } = z.object({ inputs: z.record(z.string(), z.unknown()).default({}) }).parse(await req.json()), who = { id: me.id, guest: me.guest, net: networkOf(req) };
    const run = await startRun({ who, graph: await withInputs(app, who, inputs), appId: app.id, source: "api", known: app.results }), db = await getDb();
    await db.update(schema.app).set({ runs: sql`${schema.app.runs} + 1` }).where(eq(schema.app.id, app.id));
    return json({ run: run.id, status: run.status, url: `${env.url}/api/v1/runs/${run.id}`, ...(run.endedAt && { results: finalResults(app.graph, run.results) }) }, run.endedAt ? 200 : 202);
  } catch (e) { return asResponse(e); }
}
