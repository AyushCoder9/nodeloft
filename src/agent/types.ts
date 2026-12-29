import type { Command } from "@/engine/commands";
import type { Issue } from "@/engine/graph";

export type AgentMode = "ask" | "plan" | "auto";
/** What the browser receives while the agent works. */
export type AgentEvent =
  | { type: "text"; text: string }
  | { type: "step"; label: string; problems?: string[] }
  | { type: "commands"; commands: Command[] }
  | { type: "ask"; question: string; options: string[] }
  | { type: "run"; targets?: string[] }
  | { type: "done"; issues: Issue[]; model?: string }
  | { type: "error"; error: string; hint?: string; needsKey?: string };
export interface AgentMessage { role: "user" | "agent"; text: string; steps?: string[]; at: number; changed?: number; ask?: { question: string; options: string[] } }
