import { z } from "zod";
import { json, route } from "@/server/http";
import { graphSchema } from "@/server/graph-input";
import { createWorkflow } from "@/server/workflows";

const body = z.object({ template: z.string().max(60).optional(), name: z.string().trim().min(1).max(120).optional(), graph: graphSchema.optional() });
export const POST = route(async ({ req, me }) => json({ id: (await createWorkflow(me.id, body.parse(await req.json()))).id }, 201));
