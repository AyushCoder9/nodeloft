import { and, eq } from "drizzle-orm";
import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { isMedia, workflowInterface } from "@/nodes/defs";
import { bytesOf } from "@/server/assets";
import { getDb, schema } from "@/server/db";
import { env } from "@/server/env";
import { asResponse, networkOf, ownerOfKey } from "@/server/http";
import { Problem } from "@/server/problem";
import { findRun, startRun } from "@/server/runs";
import { finalResults, withInputs } from "@/server/workflows";

export const maxDuration = 300;
/** Each published workflow of the key's owner becomes one tool with typed inputs. */
async function handle(req: Request): Promise<Response> {
  try {
    const me = await ownerOfKey(req), db = await getDb(), apps = await db.select().from(schema.app).where(and(eq(schema.app.ownerId, me.id), eq(schema.app.live, true))).limit(60);
    return await createMcpHandler((server) => {
      server.registerTool("list_workflows", { title: "List workflows", description: "Lists the person's published Nodeloft workflows with their inputs and results.", inputSchema: z.object({}), annotations: { readOnlyHint: true } }, async () => ({ content: [{ type: "text", text: JSON.stringify(apps.map((a) => ({ tool: a.slug.replace(/-/g, "_"), name: a.name, description: a.description, page: `${env.url}/a/${a.slug}` })), null, 2) }] }));
      for (const app of apps) {
        const io = workflowInterface(app.graph), shape = Object.fromEntries(io.inputs.map((q) => [q.id, z.string().optional().describe(`${q.label}. ${q.type === "text" ? "Text." : `A public https address of ${q.type === "image" ? "an image" : `a file (${q.type})`}.`} Leave out to use the saved example.`)]));
        server.registerTool(app.slug.replace(/-/g, "_").slice(0, 60), { title: app.name, description: `${app.description || app.name}. Returns: ${io.outputs.map((o) => `${o.label} (${o.type})`).join(", ")}.`, inputSchema: z.object(shape) }, async (args) => {
          try {
            const who = { id: me.id, guest: me.guest, net: networkOf(req) }, inputs = Object.fromEntries(Object.entries(args as Record<string, unknown>).filter(([, v]) => v !== undefined)), started = await startRun({ who, graph: await withInputs(app, who, inputs), appId: app.id, source: "mcp", known: app.results });
            let run = await findRun(started.id, me.id);
            for (const end = Date.now() + 240_000; !run.endedAt && Date.now() < end; ) { await new Promise((r) => setTimeout(r, 800)); run = await findRun(started.id, me.id); }
            const content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string })[] = [{ type: "text", text: `Status: ${run.status}. Page: ${env.url}/a/${app.slug}` }];
            for (const o of finalResults(app.graph, run.results)) for (const v of o.values) {
              if (v.t === "text") content.push({ type: "text", text: `${o.label}:\n${v.text}` });
              else if (v.t === "image") { const { bytes } = await bytesOf(v, me.id), { default: sharp } = await import("sharp"); content.push({ type: "text", text: `${o.label}: ${env.url}/f/${v.asset}` }, { type: "image", data: (await sharp(bytes).resize(1024, 1024, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer()).toString("base64"), mimeType: "image/jpeg" }); }
              else if (isMedia(v)) content.push({ type: "text", text: `${o.label}: ${env.url}/f/${v.asset}` });
            }
            const errors = Object.values(run.results).filter((r) => r.status === "failed").map((r) => r.error);
            if (errors.length) content.push({ type: "text", text: `Problems: ${errors.join(" ")}` });
            return { content, isError: run.status === "failed" };
          } catch (e) { return { isError: true, content: [{ type: "text" as const, text: e instanceof Problem ? `${e.message} ${e.hint ?? ""}` : "The workflow could not run." }] }; }
        });
      }
    }, { serverInfo: { name: "Nodeloft", version: "1.0.0" }, instructions: "Runs the person's published Nodeloft workflows." })(req);
  } catch (e) { return asResponse(e); }
}
export { handle as GET, handle as POST, handle as DELETE };
