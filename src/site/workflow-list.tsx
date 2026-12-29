"use client";
import { MoreHorizontal, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Graph, NodeOutcome } from "@/engine/types";
import { ago, api, showError, toast } from "@/ui/client";
import { Dialog } from "@/ui/parts";
import { MiniGraph } from "./mini-graph";

export interface WorkflowItem { id: string; name: string; updatedAt: string; graph: Graph; results: Record<string, NodeOutcome>; app: string | null }
export function WorkflowList({ items, search }: { items: WorkflowItem[]; search?: boolean }) {
  const [list, setList] = useState(items), [q, setQ] = useState(""), [edit, setEdit] = useState<WorkflowItem | null>(null), [name, setName] = useState(""), router = useRouter(), shown = list.filter((w) => w.name.toLowerCase().includes(q.toLowerCase()));
  return <>
    {search && list.length > 4 && <label className="relative mb-5 block max-w-sm"><Search className="absolute left-3 top-2.5 size-4 text-faint" /><input className="field pl-9" placeholder="Search workflows" aria-label="Search workflows" value={q} onChange={(e) => setQ(e.target.value)} /></label>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{shown.map((w) => (
      <article key={w.id} className="card group relative overflow-hidden transition-colors hover:border-line-strong"><div className="h-36 border-b bg-bg p-3">{w.graph.nodes.length ? <MiniGraph graph={w.graph} results={w.results} className="size-full" /> : <p className="grid h-full place-items-center text-sm text-faint">Empty canvas</p>}</div>
        <div className="flex items-center gap-2 p-3.5"><div className="min-w-0 flex-1"><h3 className="truncate text-sm font-semibold"><Link href={`/w/${w.id}`} className="after:absolute after:inset-0">{w.name}</Link></h3><p className="text-xs text-faint">{ago(w.updatedAt)}{w.app && " · Published"}</p></div><button className="btn btn-quiet btn-icon relative z-10" aria-label={`Options for ${w.name}`} onClick={() => { setEdit(w); setName(w.name); }}><MoreHorizontal className="size-4" /></button></div></article>))}</div>
    {search && !shown.length && <p className="py-12 text-center text-dim">Nothing matches “{q}”.</p>}
    <Dialog open={Boolean(edit)} onClose={() => setEdit(null)} title="Workflow" foot={edit && <><button className="btn btn-bad mr-auto" onClick={async () => { if (!confirm(`Delete “${edit.name}”? This cannot be undone.`)) return; try { await api(`/api/workflows/${edit.id}`, { method: "DELETE" }); setList((l) => l.filter((x) => x.id !== edit.id)); setEdit(null); toast.ok("Deleted."); } catch (e) { showError(e); } }}>Delete</button><button className="btn" onClick={() => void api<{ id: string }>(`/api/workflows/${edit.id}`, { method: "PATCH", body: { copy: true } }).then((r) => router.push(`/w/${r.id}`), showError)}>Make a copy</button><button className="btn btn-main" disabled={!name.trim()} onClick={() => void api(`/api/workflows/${edit.id}`, { method: "PATCH", body: { name } }).then(() => { setList((l) => l.map((x) => (x.id === edit.id ? { ...x, name } : x))); setEdit(null); }, showError)}>Save name</button></>}><label className="block"><span className="label mb-1.5 block">Name</span><input className="field" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></label></Dialog>
  </>;
}
