"use client";
import { ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import { workflowInterface } from "@/nodes/defs";
import { api, showError, toast } from "@/ui/client";
import { Dialog, Spinner } from "@/ui/parts";
import { CopyButton } from "@/ui/values";
import { useEditor } from "./store";

interface App { slug: string; name: string; description: string; visibility: "private" | "link" | "gallery"; version: number; live: boolean }
const WHO = [{ id: "link", label: "Anyone with the link", help: "Not listed anywhere." }, { id: "gallery", label: "Public gallery", help: "Listed for everyone. Others can remix it." }, { id: "private", label: "Only me", help: "For your own API keys and MCP." }] as const;

export function Publish({ onClose, guest }: { onClose: () => void; guest: boolean }) {
  const id = useEditor((s) => s.id), title = useEditor((s) => s.name), graph = useEditor((s) => s.graph), change = useEditor((s) => s.change), [app, setApp] = useState<App | null | undefined>(undefined), [f, setF] = useState({ name: title, description: "", visibility: "link" as App["visibility"] }), [busy, setBusy] = useState(false), [tab, setTab] = useState<"app" | "api" | "mcp">("app");
  useEffect(() => { void api<App | null>(`/api/workflows/${id}/publish`).then((a) => { setApp(a); if (a) setF({ name: a.name, description: a.description, visibility: a.visibility }); }, showError); }, [id]);
  const io = workflowInterface(graph), inputs = graph.nodes.filter((n) => n.type.startsWith("input.")), origin = typeof location === "undefined" ? "" : location.origin, live = app?.live ? app : null, link = `${origin}/a/${live?.slug}`;
  const go = async () => { setBusy(true); try { await useEditor.getState().flush(); const a = await api<App>(`/api/workflows/${id}/publish`, { method: "PUT", body: f }); setApp({ ...f, ...a, live: true }); toast.ok(live ? "The new version is live." : "Published."); } catch (e) { showError(e); } setBusy(false); };
  const example = JSON.stringify({ inputs: Object.fromEntries(io.inputs.map((q) => [q.label, q.type === "text" ? "Your text" : "https://example.com/file"])) }, null, 2);
  const code = `curl -X POST ${origin}/api/v1/apps/${live?.slug} \\\n  -H "Authorization: Bearer nl_your_key" \\\n  -H "Content-Type: application/json" \\\n  -d '${example}'\n\n# Then wait for the results\ncurl "${origin}/api/v1/runs/RUN_ID?wait=60" -H "Authorization: Bearer nl_your_key"`;
  const mcp = `claude mcp add --transport http nodeloft ${origin}/api/mcp --header "Authorization: Bearer nl_your_key"`;
  return (
    <Dialog open onClose={onClose} title="Publish" foot={app !== undefined && <>{live && <button className="btn btn-bad mr-auto" disabled={busy} onClick={() => void api(`/api/workflows/${id}/publish`, { method: "DELETE" }).then(() => { setApp({ ...live, live: false }); toast.info("The app is offline."); }, showError)}>Take offline</button>}<button className="btn btn-main" disabled={busy || !io.outputs.length || f.name.trim().length < 2} onClick={() => void go()}>{busy && <Spinner />}{live ? "Publish new version" : "Publish"}</button></>}>
      {app === undefined ? <Spinner /> : <div className="space-y-5">
        {live && <section className="card p-4">
          <div className="mb-3 flex gap-1" role="tablist">{(["app", "api", "mcp"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-md px-2.5 py-1 text-sm ${tab === t ? "bg-raised font-medium" : "text-dim"}`}>{t === "app" ? "App page" : t === "api" ? "API" : "Claude and MCP"}</button>)}</div>
          {tab === "app" ? <div className="flex items-center gap-2"><input readOnly aria-label="App address" className="field" value={link} onFocus={(e) => e.target.select()} /><CopyButton text={link} label="Copy link" /><a className="btn btn-icon" href={link} target="_blank" aria-label="Open app"><ExternalLink className="size-4" /></a></div> : <><div className="relative"><pre tabIndex={0} className={`max-h-56 overflow-auto rounded-lg bg-bg p-3 pr-10 text-xs leading-relaxed ${tab === "mcp" ? "whitespace-pre-wrap break-words" : ""}`}><code>{tab === "api" ? code : mcp}</code></pre><span className="absolute right-1 top-1"><CopyButton text={tab === "api" ? code : mcp} /></span></div><p className="mt-2 text-sm text-dim">Create the key in <a className="text-brand-text underline" href="/settings" target="_blank">Settings</a>.{tab === "mcp" && " All your published workflows appear as tools."}</p></>}
          <p className="mt-3 text-xs text-faint">Version {live.version} is live. Edits on the canvas stay private until you publish again.</p></section>}
        <label className="block"><span className="label mb-1.5 block">Name</span><input className="field" maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="block"><span className="label mb-1.5 block">What does it do?</span><textarea className="field" rows={2} maxLength={280} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
        <fieldset><legend className="label mb-1.5">What people fill in</legend>{inputs.length ? <div className="card divide-y">{inputs.map((n) => <label key={n.id} className="flex items-center justify-between px-3 py-2.5 text-sm">{n.title || "Input"}<input type="checkbox" role="switch" className="size-4 accent-(--brand)" checked={Boolean(n.exposed)} onChange={(e) => change([{ do: "set", id: n.id, exposed: e.target.checked }])} /></label>)}</div> : <p className="text-sm text-dim">This workflow has no input nodes, so the app only has a Run button.</p>}</fieldset>
        {!io.outputs.length && <p className="rounded-lg border border-warn/50 px-3 py-2 text-sm">Add a Result node and connect it, so people can see what the workflow makes.</p>}
        <fieldset className="space-y-2"><legend className="label mb-1.5">Who can use it</legend>{WHO.map((w) => <label key={w.id} className={`flex items-start gap-3 rounded-lg border p-3 text-sm ${f.visibility === w.id ? "border-brand" : ""}`}><input type="radio" name="who" className="mt-1 accent-(--brand)" checked={f.visibility === w.id} disabled={w.id === "gallery" && guest} onChange={() => setF({ ...f, visibility: w.id })} /><span><span className="font-medium">{w.label}</span><span className="block text-dim">{w.id === "gallery" && guest ? "Sign in to publish to the gallery." : w.help}</span></span></label>)}</fieldset>
        {f.visibility !== "private" && <p className="text-sm text-dim">The current results and files are shown as the example, so check that they are fine to share.</p>}
      </div>}
    </Dialog>
  );
}
