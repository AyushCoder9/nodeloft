import { z } from "zod";
import { toolGraph, type ToolId } from "@/lib/tools";
import { json, networkOf, route } from "@/server/http";
import { startRun } from "@/server/runs";
import type { FileValue } from "@/ui/client";

export const maxDuration = 60;
const body = z.object({ tool: z.enum(["image", "edit", "enhance", "video"]), params: z.record(z.string(), z.unknown()), file: z.object({ t: z.enum(["image", "video", "audio"]), asset: z.string(), hash: z.string(), name: z.string() }).loose().nullable().default(null) });
export const POST = route(async ({ req, me }) => { const b = body.parse(await req.json()); return json(await startRun({ who: { id: me.id, guest: me.guest, net: networkOf(req) }, graph: toolGraph(b.tool as ToolId, b.params, b.file as FileValue | null), source: "app" }), 201); });
