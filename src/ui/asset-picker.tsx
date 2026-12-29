"use client";
import { FolderOpen, Search, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, type AssetItem, fileUrl, type FileValue, showError, uploadFile } from "./client";
import { Dialog, Spinner } from "./parts";

export const ACCEPT = { image: "image/jpeg,image/png,image/webp,image/gif,image/avif", video: "video/mp4,video/quicktime,video/webm", audio: "audio/*" };
export const asFile = (a: AssetItem): FileValue => ({ t: a.kind, asset: a.id, hash: a.hash, name: a.name, ...(a.width && { w: a.width }), ...(a.height && { h: a.height }) });

function Picker({ kind, onPick, onClose }: { kind: AssetItem["kind"]; onPick: (f: FileValue) => void; onClose: () => void }) {
  const [list, setList] = useState<AssetItem[] | null>(null), [q, setQ] = useState("");
  useEffect(() => { const t = setTimeout(() => void api<AssetItem[]>(`/api/assets?kind=${kind}&q=${encodeURIComponent(q)}`).then(setList, showError), q ? 200 : 0); return () => clearTimeout(t); }, [kind, q]);
  return (
    <Dialog open onClose={onClose} title="Your files" wide>
      <label className="relative mb-4 block"><Search className="absolute left-3 top-2.5 size-4 text-faint" /><input className="field pl-9" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} autoFocus aria-label="Search files" /></label>
      {!list ? <Spinner /> : !list.length ? <p className="py-10 text-center text-dim">{q ? "Nothing matches." : `No ${kind} files yet. Upload one first.`}</p> : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{list.map((a) => <button key={a.id} className="card overflow-hidden text-left hover:border-brand" onClick={() => onPick(asFile(a))}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <span className="grid aspect-square place-items-center bg-raised">{a.kind === "image" ? <img src={fileUrl(a.id, true)} alt="" loading="lazy" className="size-full object-cover" /> : <span className="text-sm text-dim">{a.kind}</span>}</span><span className="block truncate px-2.5 py-2 text-xs">{a.name}</span></button>)}</div>)}
    </Dialog>
  );
}

/** Upload, drop, or choose a file. Used by nodes, tools and app pages. */
export function FileField({ kind, value, onChange, disabled, compact }: { kind: AssetItem["kind"]; value: FileValue | null; onChange: (f: FileValue | null) => void; disabled?: boolean; compact?: boolean }) {
  const [share, setShare] = useState<number | null>(null), [picking, setPicking] = useState(false), [over, setOver] = useState(false), input = useRef<HTMLInputElement>(null);
  const take = async (file?: File) => { if (!file) return; setShare(0); try { onChange(await uploadFile(file, setShare)); } catch (e) { showError(e); } setShare(null); };
  if (value) return (
    <div className="group/file relative">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {value.t === "image" ? <img src={fileUrl(value.asset, compact)} alt={value.name} draggable={false} className={`w-full rounded-lg bg-raised object-cover ${compact ? "h-44" : "max-h-80 object-contain"}`} /> : value.t === "video" ? <video src={fileUrl(value.asset)} controls preload="metadata" className="nodrag w-full rounded-lg bg-black" /> : <audio src={fileUrl(value.asset)} controls preload="metadata" className="nodrag w-full" />}
      <div className="mt-1.5 flex items-center gap-2 text-xs text-dim"><span className="min-w-0 flex-1 truncate">{value.name}</span>{!disabled && <button className="flex items-center gap-1 hover:text-fg" onClick={() => onChange(null)}><X className="size-3.5" />Remove</button>}</div>
    </div>
  );
  return (
    <div className="nodrag" onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); void take(e.dataTransfer.files[0]); }}>
      <input ref={input} type="file" accept={ACCEPT[kind]} className="hidden" onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} aria-label={`Upload ${kind}`} />
      <button disabled={disabled || share !== null} onClick={() => input.current?.click()} className={`flex w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed px-3 text-sm text-dim transition-colors hover:border-brand hover:text-fg ${compact ? "py-5" : "py-10"} ${over ? "border-brand bg-brand-soft" : "border-line-strong"}`}>
        {share !== null ? <><Spinner />{share < 1 ? `Uploading ${Math.round(share * 100)}%` : "Checking file"}</> : <><Upload className="size-4" />Drop {kind === "audio" ? "a recording" : `${kind === "image" ? "an" : "a"} ${kind}`} or click</>}
      </button>
      {!disabled && <button className="btn btn-quiet btn-sm mt-1 w-full" onClick={() => setPicking(true)}><FolderOpen className="size-3.5" />Choose from assets</button>}
      {picking && <Picker kind={kind} onClose={() => setPicking(false)} onPick={(f) => { onChange(f); setPicking(false); }} />}
    </div>
  );
}
