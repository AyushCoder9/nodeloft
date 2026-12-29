import type { Metadata } from "next";
import Link from "next/link";
import { TemplateCard } from "@/site/cards";
import { WorkflowList } from "@/site/workflow-list";
import { needMe } from "@/server/auth";
import { listWorkflows } from "@/server/workflows";
import { TEMPLATES } from "@/templates";
import { PromptBox, StartButton } from "@/ui/start";
export const metadata: Metadata = { title: "Home" };
export default async function Page() {
  const me = (await needMe()), mine = await listWorkflows(me.id, 6);
  return <>
    <section className="mx-auto max-w-2xl pb-12 pt-6 text-center sm:pt-12"><h1 className="text-3xl font-semibold sm:text-4xl">What do you want to make?</h1><div className="mt-6"><PromptBox autoFocus ideas={["Three ad posters from a product photo", "Notes and actions from a recording", "A storyboard from my script"]} /></div><StartButton className="btn btn-quiet btn-sm mt-3">Or start with an empty canvas</StartButton></section>
    {mine.length > 0 && <section className="mb-12"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">Recent</h2><Link href="/workflows" className="btn btn-quiet btn-sm">All workflows</Link></div><WorkflowList items={mine} /></section>}
    <section><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">Start from a template</h2><Link href="/templates" className="btn btn-quiet btn-sm">All templates</Link></div><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{TEMPLATES.slice(0, 6).map((t) => <TemplateCard key={t.id} template={t} />)}</div></section>
  </>;
}
