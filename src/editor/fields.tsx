"use client";
import { useEffect, useState } from "react";
import { modelById, MODELS } from "@/ai/models";
import type { GraphNode, ParamDef, PortDef } from "@/engine/types";
import type { SubflowRef } from "@/nodes/defs";
import { FileField } from "@/ui/asset-picker";
import { api, type FileValue, showError } from "@/ui/client";
import { useEditor } from "./store";

/** One setting, drawn from its definition. Used on node cards, in the side panel and in comparisons. */
export function ParamField({ node, def, wired, compact }: { node: GraphNode; def: ParamDef; wired?: boolean; compact?: boolean }) {
  const change = useEditor((s) => s.change), locked = useEditor((s) => s.readOnly || Boolean(s.draft));
  const value = node.params[def.id] ?? def.default, set = (v: unknown, merge = false) => change([{ do: "set", id: node.id, params: { [def.id]: v } }], merge ? `${node.id}.${def.id}` : undefined);
  const id = `${compact ? "c" : "p"}-${node.id}-${def.id}`, off = locked || wired, hint = wired ? "Comes from the connected node" : def.kind === "text" || def.kind === "textarea" || def.kind === "code" ? def.placeholder : undefined;
  const label = !compact && <label htmlFor={id} className="label mb-1.5 flex items-center justify-between">{def.label}{wired && <span className="text-xs font-normal text-brand-text">Connected</span>}</label>;
  if (def.kind === "toggle") return <label className="flex items-center justify-between gap-3 text-sm"><span className="label">{def.label}</span><input type="checkbox" role="switch" className="size-4 accent-(--brand)" checked={Boolean(value)} disabled={off} onChange={(e) => set(e.target.checked)} /></label>;
  return (
    <div className="nodrag">
      {label}
      {(def.kind === "textarea" || def.kind === "code") && <textarea id={id} aria-label={def.label} className="field nowheel block resize-y leading-relaxed" rows={compact ? 2 : 6} value={wired ? "" : String(value ?? "")} placeholder={hint} disabled={off} maxLength={def.max} onChange={(e) => set(e.target.value, true)} />}
      {def.kind === "text" && <input id={id} aria-label={def.label} className="field" value={wired ? "" : String(value ?? "")} placeholder={hint} disabled={off} maxLength={def.max} onChange={(e) => set(e.target.value, true)} />}
      {(def.kind === "slider" || def.kind === "number") && (
        <div className="flex items-center gap-3">
          {def.kind === "slider" && <input id={id} aria-label={def.label} type="range" className="min-w-0 flex-1 accent-(--brand)" min={def.min} max={def.max} step={def.step ?? 1} value={Number(value)} disabled={off} onChange={(e) => set(Number(e.target.value), true)} />}
          <span className={`relative ${def.kind === "slider" ? "w-20 shrink-0" : "w-full"}`}><input id={def.kind === "number" ? id : undefined} aria-label={`${def.label} value`} type="number" className="field py-1.5 tabular-nums" min={def.min} max={def.max} step={def.step ?? 1} value={Number(value)} disabled={off} onChange={(e) => e.target.value !== "" && set(Math.min(def.max, Math.max(def.min, Number(e.target.value))), true)} />{def.unit && <span className="pointer-events-none absolute right-7 top-1.5 text-xs leading-6 text-faint">{def.unit}</span>}</span>
        </div>
      )}
      {def.kind === "select" && (def.options.length <= 3 && !compact ? <div className="flex rounded-lg border bg-bg p-0.5" role="group" aria-label={def.label}>{def.options.map((o) => <button key={o.value} disabled={off} aria-pressed={value === o.value} onClick={() => set(o.value)} className={`flex-1 rounded-md px-2 py-1 text-[13px] ${value === o.value ? "bg-raised font-medium" : "text-dim hover:text-fg"}`}>{o.label}</button>)}</div>
        : <select id={id} aria-label={def.label} className="field" value={String(value)} disabled={off} onChange={(e) => set(e.target.value)}>{def.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>)}
      {def.kind === "model" && <ModelSelect id={id} label={def.label} family={def.family} value={String(value)} disabled={off} onChange={(v) => set(v)} edit={node.type === "ai.edit"} />}
      {def.kind === "asset" && <FileField kind={def.media} value={(value as FileValue | null) ?? null} compact={compact} disabled={off} onChange={(f) => set(f)} />}
      {def.kind === "workflow" && <WorkflowSelect value={value as SubflowRef | null} disabled={off} onChange={(v) => set(v)} />}
      {def.help && !compact && <p className="mt-1 text-xs text-faint">{def.help}</p>}
    </div>
  );
}

export function ModelSelect({ value, onChange, family, disabled, id, label, edit }: { value: string; onChange: (v: string) => void; family: "text" | "image" | "video"; disabled?: boolean; id?: string; label: string; edit?: boolean }) {
  const list = MODELS.filter((m) => m.family === family && (!edit || m.edits)), m = modelById(value);
  return <>
    <select id={id} aria-label={label} className="field" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {family === "text" && <option value="auto">Automatic (free)</option>}
      <optgroup label="Free">{list.filter((x) => x.access === "free").map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</optgroup>
      <optgroup label="With your own key">{list.filter((x) => x.access === "key").map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</optgroup>
    </select>
    <p className="mt-1 text-xs text-faint">{value === "auto" ? "Uses the best free model that is available." : m ? `${m.note}.${m.access === "key" ? " Needs your key in Settings." : ""}` : "This model is no longer offered."}</p>
  </>;
}

function WorkflowSelect({ value, onChange, disabled }: { value: SubflowRef | null; onChange: (v: SubflowRef | null) => void; disabled?: boolean }) {
  const [list, setList] = useState<SubflowRef[] | null>(null), self = useEditor((s) => s.id);
  useEffect(() => { void api<{ id: string; name: string; inputs: PortDef[]; outputs: PortDef[] }[]>("/api/workflows").then((l) => setList(l.filter((w) => w.id !== self)), showError); }, [self]);
  return <><select className="field" aria-label="Workflow" value={value?.id ?? ""} disabled={disabled || !list} onChange={(e) => onChange(list?.find((w) => w.id === e.target.value) ?? null)}><option value="">{list ? (list.length ? "Choose a workflow" : "No other workflows yet") : "Loading…"}</option>{list?.map((w) => <option key={w.id} value={w.id} disabled={!w.outputs.length}>{w.name}{w.outputs.length ? "" : " (no Result node)"}</option>)}</select>
    {value && <p className="mt-1 text-xs text-faint">Choose it again to pick up new inputs or results.</p>}</>;
}
