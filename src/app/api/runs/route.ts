import { z } from "zod";
import { json, networkOf, route } from "@/server/http";
import { graphSchema } from "@/server/graph-input";
import { runsOf, startRun } from "@/server/runs";
import { myWorkflow } from "@/server/workflows";

export const maxDuration = 60;
const body = z.object({ workflow: z.string(), graph: graphSchema, targets: z.array(z.string()).max(300).optional(), source: z.enum(["editor", "compare", "agent"]).default("editor") });
export const POST = route(async ({ req, me }) => {
  const b = body.parse(await req.json()), w = await myWorkflow(b.workflow, me.id);
  return json(await startRun({ who: { id: me.id, guest: me.guest, net: networkOf(req) }, graph: b.graph, targets: b.targets, source: b.source, workflowId: w.id, known: w.results }), 201);
});
export const GET = route(async ({ req, me }) => json(await runsOf(new URL(req.url).searchParams.get("workflow") ?? "", me.id)));
