import { z } from "zod";
import type { Graph } from "@/engine/types";

const id = z.string().min(1).max(160), pos = z.number().finite().min(-1e6).max(1e6);
export const graphSchema: z.ZodType<Graph> = z.object({
  nodes: z.array(z.object({ id, type: z.string().max(40), x: pos, y: pos, w: pos.optional(), h: pos.optional(), title: z.string().max(120).optional(), params: z.record(z.string().max(40), z.unknown()), roll: z.number().int().optional(), exposed: z.boolean().optional() })).max(300),
  edges: z.array(z.object({ id: z.string().max(400), from: id, fromPort: id, to: id, toPort: id })).max(900),
}).refine((g) => JSON.stringify(g).length < 900_000, "This workflow is too large.") as z.ZodType<Graph>;

export const patchSchema = z.object({ nodes: z.array(z.any()), edges: z.array(z.any()), gone: z.array(id), cut: z.array(z.string().max(400)) });
