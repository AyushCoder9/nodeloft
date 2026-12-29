"use client";
import { AudioLines, Bot, Braces, Captions, CaseSensitive, Clapperboard, Crop, Film, Flag, Frame, GitFork, Globe, Image, ImagePlus, ListTree, type LucideIcon, Scaling, Sparkles, SplitSquareVertical, StickyNote, Type, UserCheck, Video, Volume2, Wand2, Workflow, X, ZoomIn } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { useToasts } from "./client";

const ICONS: Record<string, LucideIcon> = { AudioLines, Bot, Braces, Captions, CaseSensitive, Clapperboard, Crop, Film, Flag, Frame, GitFork, Globe, Image, ImagePlus, ListTree, Scaling, Sparkles, SplitSquareVertical, StickyNote, Type, UserCheck, Video, Volume2, Wand2, Workflow, ZoomIn };
export const NodeIcon = ({ name, className }: { name: string; className?: string }) => { const I = ICONS[name] ?? Sparkles; return <I className={className} aria-hidden="true" />; };

/** A dialog built on the browser's own, so focus, Escape and background blocking are handled correctly. */
export function Dialog({ open, onClose, title, children, wide, foot }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; foot?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onMouseDown={(e) => e.target === ref.current && onClose()} aria-label={title} className={`w-[calc(100vw-2rem)] ${wide ? "max-w-5xl" : "max-w-lg"} max-h-[88dvh] rounded-2xl border border-line bg-surface p-0 shadow-pop`}>
      {open && <div className="flex max-h-[88dvh] flex-col">
        <header className="flex items-center justify-between gap-4 border-b px-5 py-3.5"><h2 className="text-base font-semibold">{title}</h2><button className="btn btn-quiet btn-icon" onClick={onClose} aria-label="Close"><X className="size-4" /></button></header>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {foot && <footer className="flex flex-wrap items-center justify-end gap-2 border-t px-5 py-3.5">{foot}</footer>}
      </div>}
    </dialog>
  );
}

export function Toasts() {
  const { list, drop } = useToasts();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className="pointer-events-auto flex w-full max-w-md animate-[rise_.18s_ease-out] items-start gap-3 rounded-xl border border-line-strong bg-raised px-4 py-3 text-sm shadow-pop">
          <span className={`mt-1.5 size-2 shrink-0 rounded-full ${t.tone === "bad" ? "bg-bad" : t.tone === "ok" ? "bg-ok" : "bg-brand"}`} />
          <div className="min-w-0 flex-1"><p className="font-medium">{t.text}</p>{t.hint && <p className="text-dim">{t.hint}</p>}</div>
          {t.action && <button className="font-medium text-brand-text" onClick={() => { t.action!.run(); drop(t.id); }}>{t.action.label}</button>}
          <button onClick={() => drop(t.id)} aria-label="Dismiss" className="text-faint hover:text-fg"><X className="size-4" /></button>
        </div>
      ))}
    </div>
  );
}
export const Spinner = ({ className = "size-4" }: { className?: string }) => <span className={`inline-block animate-spin rounded-full border-2 border-current border-r-transparent ${className}`} role="status" aria-label="Loading" />;
export const Kbd = ({ children }: { children: ReactNode }) => <kbd className="rounded border border-line-strong bg-raised px-1.5 py-0.5 font-sans text-[11px] text-dim">{children}</kbd>;
