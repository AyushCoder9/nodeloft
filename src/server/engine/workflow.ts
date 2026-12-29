import { createHook } from "workflow";
import type { PlanNode } from "@/engine/graph";
import { runStatus, schedule } from "@/engine/schedule";
import type { NodeOutcome } from "@/engine/types";
import { announce, finishRun, runNode, type Job } from "./steps";

export const approvalToken = (runId: string, nodeId: string) => `approve:${runId}:${nodeId}`;

/** The durable part of a run. It survives restarts and deploys, and only decides what happens next; steps do the work. */
export async function runGraph(job: Job, plan: PlanNode[], ready: Record<string, NodeOutcome>) {
  "use workflow";
  const results = await schedule(plan, async (node, inputs) => {
    if (node.type !== "logic.approval") return runNode(job, node, inputs);
    using hook = createHook<{ ok: boolean }>({ token: approvalToken(job.runId, node.id) });
    await announce(job, node.id, "waiting");
    const { ok } = await hook;
    const outcome: NodeOutcome = ok ? { status: "done", outputs: inputs } : { status: "skipped", outputs: {}, error: "Not approved." };
    await announce(job, node.id, outcome.status, outcome);
    return outcome;
  }, { ready, onSkip: (node, outcome) => announce(job, node.id, "skipped", outcome) });
  await finishRun(job, runStatus(results));
}
