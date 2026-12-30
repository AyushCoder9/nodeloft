"use client";
import { Check, Copy, Download, Maximize2 } from "lucide-react";
import { useState } from "react";
import type { Value } from "@/engine/types";
import { isMedia, toText } from "@/nodes/defs";
import { fileUrl } from "./client";
import { Dialog } from "./parts";
import { RichText } from "./rich-text";

export function CopyButton({ text, label = "Copy", className = "btn btn-quiet btn-icon" }: { text: string; label?: string; className?: string }) {
  const [ok, set] = useState(false);
  return <button className={className} aria-label={label} title={label} onClick={() => { void navigator.clipboard.writeText(text); set(true); setTimeout(() => set(false), 1400); }}>{ok ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />}{className.includes("btn-icon") ? null : ok ? "Copied" : label}</button>;
}

function Media({ v, small, onOpen }: { v: Extract<Value, { asset: string }>; small?: boolean; onOpen?: () => void }) {
  const src = fileUrl(v.asset, small && v.t === "image");
  if (v.t === "video") return <video src={src} controls preload="metadata" className="nodrag col-span-full w-full rounded-lg bg-black" />;
  if (v.t === "audio") return <audio src={src} controls preload="metadata" className="nodrag col-span-full w-full min-w-0" />;
  const img = <img src={src} alt="Result" loading="lazy" decoding="async" draggable={false} width={v.w} height={v.h} className={small ? "block w-full rounded-lg bg-raised object-cover" : "block h-auto w-full rounded-lg bg-raised object-cover"} style={small ? { height: "auto", aspectRatio: "var(--shape, auto)", maxHeight: "var(--tall, none)" } : undefined} />;
  return onOpen ? <button onClick={onOpen} className="group/img relative block w-full" aria-label="Open image">{img}<Maximize2 className="absolute right-2 top-2 size-6 rounded-md bg-black/60 p-1 text-white opacity-0 transition-opacity group-hover/img:opacity-100" /></button> : img;
}

/** Saved results can come back in another order, so pictures always go first and players take a full row. */
const ORDER = ["image", "video", "audio"];

/** Shows any list of values: pictures in a grid, text as text, sound and video with players. */
export function Values({ values, compact }: { values: Value[]; compact?: boolean }) {
  const [open, setOpen] = useState<Extract<Value, { asset: string }> | null>(null), media = values.filter(isMedia).sort((a, b) => ORDER.indexOf(a.t) - ORDER.indexOf(b.t)), pictures = media.filter((v) => v.t === "image").length, texts = values.filter((v) => !isMedia(v)).map(toText);
  return (
    <div className="space-y-2">
      {media.length > 0 && <div style={compact ? ({ "--tall": "176px", ...(pictures > 1 && { "--shape": pictures > 3 ? "1" : "4/5" }) } as React.CSSProperties) : undefined} className={`grid gap-1.5 ${pictures > 1 ? (compact ? (pictures > 2 ? "grid-cols-3" : "grid-cols-2") : "grid-cols-2 sm:grid-cols-3") : ""}`}>{media.map((v, i) => <Media key={`${v.asset}${i}`} v={v} small={compact || pictures > 1} onOpen={v.t === "image" ? () => setOpen(v) : undefined} />)}</div>}
      {texts.map((t, i) => (
        <div key={i} className={`group/t relative break-words ${compact ? "text-[13px] leading-relaxed" : "rounded-lg border bg-bg p-3 text-sm leading-relaxed"}`}><RichText text={t} />{!compact && <CopyButton text={t} className="btn btn-icon absolute right-2 top-2 size-7! opacity-0 focus:opacity-100 group-hover/t:opacity-100" />}</div>
      ))}
      <Dialog open={Boolean(open)} onClose={() => setOpen(null)} title="Result" wide foot={open && <a className="btn" href={fileUrl(open.asset)} download={`nodeloft-${open.asset}`}><Download className="size-4" />Download</a>}>{open && <div className="mx-auto w-fit max-w-full [&_img]:max-h-[68dvh] [&_img]:w-auto"><Media v={open} /></div>}</Dialog>
    </div>
  );
}
