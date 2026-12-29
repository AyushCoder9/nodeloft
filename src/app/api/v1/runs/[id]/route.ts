import { eq } from "drizzle-orm";
import { isMedia } from "@/nodes/defs";
import { getDb, schema } from "@/server/db";
import { env } from "@/server/env";
import { asResponse, json, ownerOfKey } from "@/server/http";
import { mayRead } from "@/server/assets";
import { findRun, stopRun, streamRun } from "@/server/runs";
import { isSample, samplePath } from "@/server/samples";
import { storage } from "@/server/storage";
import { finalResults } from "@/server/workflows";

export const maxDuration = 300;
type C = { params: Promise<{ id: string }> };
/** `?wait=30` holds the answer until the run ends or that many seconds pass. `?stream=1` sends live events. */
export async function GET(req: Request, { params }: C) {
  try {
    const me = await ownerOfKey(req), q = new URL(req.url).searchParams, id = (await params).id;
    let run = await findRun(id, me.id);
    if (q.get("stream")) return await streamRun(run, Number(q.get("from")) || 0, req.signal);
    for (const end = Date.now() + Math.min(120, Number(q.get("wait")) || 0) * 1000; !run.endedAt && Date.now() < end; ) { await new Promise((r) => setTimeout(r, 700)); run = await findRun(id, me.id); }
    const db = await getDb(), [app] = run.appId ? await db.select().from(schema.app).where(eq(schema.app.id, run.appId)).limit(1) : [];
    const results = app ? finalResults(app.graph, run.results) : [];
    const open = async (asset: string) => { if (isSample(asset)) return env.url + samplePath(asset); const a = await mayRead(asset, me.id); return a ? ((await storage.link(a.fileKey)) ?? `${env.url}/f/${asset}`) : null; };
    return json({ run: run.id, status: run.status, results: await Promise.all(results.map(async (r) => ({ ...r, values: await Promise.all(r.values.map(async (v) => (isMedia(v) ? { type: v.t, asset: v.asset, url: await open(v.asset) } : v.t === "text" ? { type: "text", text: v.text } : { type: "data", data: v.json }))) }))), errors: Object.values(run.results).filter((o) => o.status === "failed").map((o) => o.error) });
  } catch (e) { return asResponse(e); }
}
export async function DELETE(req: Request, { params }: C) { try { const me = await ownerOfKey(req), r = await stopRun(await findRun((await params).id, me.id)); return json({ run: r.id, status: r.status }); } catch (e) { return asResponse(e); } }
