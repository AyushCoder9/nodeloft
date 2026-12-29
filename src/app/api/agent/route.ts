import { and, desc, eq, ilike } from "drizzle-orm";
import { z } from "zod";
import { runAgent } from "@/agent/agent";
import { runTestAgent } from "@/agent/agent-test";
import type { AgentEvent, AgentMessage } from "@/agent/types";
import { getDb, schema } from "@/server/db";
import { env } from "@/server/env";
import { json, networkOf, route } from "@/server/http";
import { graphSchema } from "@/server/graph-input";
import { Problem } from "@/server/problem";
import { myWorkflow } from "@/server/workflows";

export const maxDuration = 300;
const body = z.object({ workflow: z.string(), message: z.string().trim().min(1).max(6000), mode: z.enum(["ask", "plan", "auto"]), graph: graphSchema, selection: z.array(z.string()).max(300).default([]), model: z.string().max(60).optional() });
const T = schema.agentThread;

export const GET = route(async ({ req, me }) => { const w = await myWorkflow(new URL(req.url).searchParams.get("workflow") ?? "", me.id), db = await getDb(), [t] = await db.select().from(T).where(eq(T.workflowId, w.id)).limit(1); return json(t?.messages ?? []); });

export const POST = route(async ({ req, me }) => {
  const b = body.parse(await req.json()), w = await myWorkflow(b.workflow, me.id), db = await getDb(), [thread] = await db.select().from(T).where(eq(T.workflowId, w.id)).limit(1);
  const history = (thread?.messages ?? []) as AgentMessage[], enc = new TextEncoder(), reply: AgentMessage = { role: "agent", text: "", steps: [], at: Date.now() };
  const stop = new AbortController();
  req.signal.addEventListener("abort", () => stop.abort());
  const stream = new ReadableStream<Uint8Array>({
    async start(c) {
      const emit = (e: AgentEvent) => {
        if (e.type === "text") reply.text += e.text;
        if (e.type === "step") reply.steps!.push(e.label);
        if (e.type === "ask") reply.ask = { question: e.question, options: e.options };
        if (e.type === "commands") reply.changed = (reply.changed ?? 0) + e.commands.filter((x) => x.do !== "move").length;
        try { c.enqueue(enc.encode(`${JSON.stringify(e)}\n`)); } catch { /* the person left */ }
      };
      const beat = setInterval(() => { try { c.enqueue(enc.encode("\n")); } catch { clearInterval(beat); } }, 4000);
      try {
        const A = schema.asset;
        await (env.testAi ? runTestAgent : runAgent)({ who: { id: me.id, guest: me.guest, net: networkOf(req) }, message: b.message, mode: b.mode, graph: b.graph, results: w.results, selection: b.selection, history, model: b.model, signal: stop.signal,
          assets: (q) => db.select().from(A).where(and(eq(A.ownerId, me.id), eq(A.ready, true), ...(q ? [ilike(A.name, `%${q.replace(/[%_\\]/g, "\\$&")}%`)] : []))).orderBy(desc(A.createdAt)).limit(20) }, emit);
        const messages = [...history, { role: "user" as const, text: b.message, at: Date.now() }, reply].slice(-40);
        await db.insert(T).values({ workflowId: w.id, messages }).onConflictDoUpdate({ target: T.workflowId, set: { messages, updatedAt: new Date() } });
      } catch (e) {
        if (!stop.signal.aborted) { if (!(e instanceof Problem)) console.error("agent", e); emit(e instanceof Problem ? { type: "error", error: e.message, hint: e.hint, needsKey: e.extra?.needsKey as string | undefined } : { type: "error", error: "The agent stopped unexpectedly.", hint: "Please try again." }); }
      }
      clearInterval(beat);
      try { c.close(); } catch { /* already closed */ }
    },
    cancel() { stop.abort(); },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
});
