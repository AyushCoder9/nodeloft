import type { Metadata } from "next";
import { TemplateCard } from "@/site/cards";
import { TEMPLATES } from "@/templates";
export const metadata: Metadata = { title: "Templates", description: "Twelve ready-made AI workflows that open with finished results." };
export const dynamic = "force-static";
export default function Page() {
  const groups = [...new Set(TEMPLATES.map((t) => t.group))];
  return <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6"><h1 className="text-4xl font-semibold sm:text-5xl">Templates</h1><p className="mt-3 max-w-xl text-lg text-dim">Each one opens with finished results. Swap the input, press Run, and only the changed parts run again.</p>
    {groups.map((g) => <section key={g} className="mt-12"><h2 className="text-xl font-semibold">{g}</h2><div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{TEMPLATES.filter((t) => t.group === g).map((t) => <TemplateCard key={t.id} template={t} />)}</div></section>)}</div>;
}
