import type { Graph, NodeOutcome } from "@/engine/types";
import type { Template } from "@/templates";
import { templateResults } from "@/templates/results";
import { StartButton } from "@/ui/start";
import { coverOf, MiniGraph } from "./mini-graph";

export function TemplateCard({ template: t }: { template: Template }) {
  const results = templateResults(t.id);
  return (
    <article className="card flex flex-col overflow-hidden transition-colors hover:border-line-strong"><div className="grid h-44 place-items-center border-b bg-bg p-3"><MiniGraph graph={t.graph} results={results} className="size-full" /></div>
      <div className="flex flex-1 flex-col p-4"><h3 className="font-semibold">{t.name}</h3><p className="mt-1 flex-1 text-sm text-dim">{t.tagline}</p><StartButton template={t.id} className="btn btn-sm mt-4 self-start">Open template</StartButton></div></article>
  );
}
export interface GalleryItem { slug: string; name: string; description: string; author: string; remixes: number; runs: number; graph: Graph; results: Record<string, NodeOutcome> }
export function GalleryCard({ item: a }: { item: GalleryItem }) {
  const cover = coverOf(a.results, a.graph);
  return (
    <article className="card group relative flex flex-col overflow-hidden transition-colors hover:border-line-strong"><div className="grid h-44 place-items-center overflow-hidden border-b bg-bg">{cover ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={cover.startsWith("tpl_") ? `/templates/files/${cover.slice(4)}` : `/f/${cover}?s=t`} alt="" loading="lazy" className="size-full object-cover" /> : <MiniGraph graph={a.graph} results={a.results} className="size-full p-3" />}</div>
      <div className="flex flex-1 flex-col p-4"><h3 className="font-semibold"><a href={`/a/${a.slug}`} className="after:absolute after:inset-0">{a.name}</a></h3><p className="mt-1 line-clamp-2 flex-1 text-sm text-dim">{a.description}</p><p className="mt-3 flex justify-between text-xs text-faint"><span>By {a.author}</span><span>{a.runs} runs · {a.remixes} remixes</span></p></div></article>
  );
}
