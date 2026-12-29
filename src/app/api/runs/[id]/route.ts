import { z } from "zod";
import { json, route } from "@/server/http";
import { answerApproval, findRun, stopRun, view } from "@/server/runs";

type P = { id: string };
export const GET = route<P>(async ({ me, params }) => json(view(await findRun(params.id, me.id))));
export const POST = route<P>(async ({ req, me, params }) => { const b = z.object({ approve: z.string(), ok: z.boolean() }).parse(await req.json()); await answerApproval(await findRun(params.id, me.id), b.approve, b.ok); return json({ ok: true }); });
export const DELETE = route<P>(async ({ me, params }) => json(await stopRun(await findRun(params.id, me.id))));
