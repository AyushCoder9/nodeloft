import type { Metadata } from "next";
import Link from "next/link";
import { WorkflowList } from "@/site/workflow-list";
import { needMe } from "@/server/auth";
import { listWorkflows } from "@/server/workflows";
import { StartButton } from "@/ui/start";
export const metadata: Metadata = { title: "Workflows" };
export default async function Page() {
  const list = await listWorkflows((await needMe()).id);
  return <><div className="mb-6 flex items-center justify-between"><h1 className="text-2xl font-semibold">Workflows</h1><StartButton className="btn btn-main">New workflow</StartButton></div>{list.length ? <WorkflowList items={list} search /> : <div className="card px-6 py-16 text-center"><p className="text-lg font-semibold">No workflows yet</p><p className="mt-1 text-dim">Start with an empty canvas, or open a template that already works.</p><Link href="/templates" className="btn mt-5">Browse templates</Link></div>}</>;
}
