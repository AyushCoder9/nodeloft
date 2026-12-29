import { spend } from "@/server/limits";
import { findTemplates } from "@/templates";
import type { AgentRequest } from "./agent";
import { AgentSession } from "./session";
import type { AgentEvent } from "./types";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A scripted stand-in for AI_MODE=test. It uses the same session, edits and checks as the real agent. */
export async function runTestAgent(req: AgentRequest, emit: (e: AgentEvent) => void): Promise<AgentSession> {
  await spend(req.who, "agent");
  const s = new AgentSession(req.graph, req.results, req.selection), t = findTemplates(req.message, 1)[0], show = () => { const c = s.fresh(); if (c.length) emit({ type: "commands", commands: c }); };
  await wait(200);
  if (req.mode === "ask") { emit({ type: "text", text: "[Test agent] Ask mode never changes the canvas." }); emit({ type: "done", issues: s.issues(), model: "test" }); return s; }
  if (!req.graph.nodes.length && t) { emit({ type: "step", label: "Starting from a template" }); s.useTemplate(t.id); }
  else {
    const last = req.graph.nodes.find((n) => n.type === "ai.text");
    emit({ type: "step", label: "Correcting an edit" });
    s.edit([{ do: "add", id: "agent-ask", type: "ai.text", title: "New step", settings: [{ name: "prompt", value: req.message.slice(0, 200) }] }, { do: "connect", from: "nowhere", to: "agent-ask" }]);
    s.edit([{ do: "add", id: "agent-out", type: "output", title: "Result" }, { do: "connect", from: "agent-ask", to: "agent-out" }, ...(last ? [{ do: "connect" as const, from: last.id, to: "agent-ask", toPort: "context" }] : [])]);
  }
  show(); await wait(200);
  for (const word of "[Test agent] I built this from your request. Check the preview, then accept it.".match(/\S+\s*/g)!) { emit({ type: "text", text: word }); await wait(10); }
  if (req.mode === "auto" && !s.issues().some((i) => i.level === "error")) emit({ type: "run" });
  emit({ type: "done", issues: s.issues(), model: "test" });
  return s;
}
