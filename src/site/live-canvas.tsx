"use client";
import { Check, Play, Zap } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "@/ui/parts";

export interface DemoNode { id: string; title: string; type: "text" | "image"; x: number; y: number; text?: string; images?: string[]; ms: number; w?: number }
export interface Demo { nodes: DemoNode[]; wires: [string, string, "text" | "image"][] }
type State = "hidden" | "idle" | "running" | "done" | "saved";
const W = 208, SPACE = { w: 1060, h: 520 };

/**
 * The home page canvas. It is a small editor of its own, without the full
 * editor's code: nodes can be dragged, wires follow, and Run replays a real saved run.
 */
export function LiveCanvas({ demo, prompt, stage }: { demo: Demo; prompt: string; stage?: "build" | "run" | "change" }) {
  const [pos, setPos] = useState(() => Object.fromEntries(demo.nodes.map((n) => [n.id, { x: n.x, y: n.y }]))), [state, setState] = useState<Record<string, State>>(() => Object.fromEntries(demo.nodes.map((n) => [n.id, "done"]))), [typed, setTyped] = useState(prompt), [scale, setScale] = useState(1), [busy, setBusy] = useState(false), [size, setSize] = useState<Record<string, number>>({});
  const box = useRef<HTMLDivElement>(null), token = useRef(0), drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const alive = (t: number) => t === token.current, wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const play = useCallback(async (mode: "build" | "run" | "change") => {
    const t = ++token.current, all = (s: State) => Object.fromEntries(demo.nodes.map((n) => [n.id, s]));
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setState(all("done")); setTyped(prompt); return; }
    setBusy(true);
    if (mode === "build") {
      setState(all("hidden")); setTyped("");
      for (let i = 1; i <= prompt.length; i++) { await wait(22); if (!alive(t)) return; setTyped(prompt.slice(0, i)); }
      for (const n of demo.nodes) { await wait(170); if (!alive(t)) return; setState((s) => ({ ...s, [n.id]: "idle" })); }
      await wait(350);
    } else setState(all(mode === "change" ? "saved" : "idle"));
    // Same rule as the real engine: a node starts as soon as everything before it is ready.
    const needs = (id: string) => demo.wires.filter((w) => w[1] === id).map((w) => w[0]), dirty = new Set(mode === "change" ? demo.nodes.filter((n) => n.id === "poster").map((n) => n.id) : demo.nodes.map((n) => n.id)), ended = new Map<string, Promise<void>>();
    for (const n of demo.nodes) ended.set(n.id, (async () => { await Promise.all(needs(n.id).map((i) => ended.get(i))); if (!dirty.has(n.id) || !alive(t)) return; if (n.ms > 0) { setState((s) => ({ ...s, [n.id]: "running" })); await wait(Math.min(1500, Math.max(450, n.ms / 3))); } if (alive(t)) setState((s) => ({ ...s, [n.id]: "done" })); })());
    await Promise.all(ended.values());
    if (alive(t)) setBusy(false);
  }, [demo, prompt]);

  useEffect(() => { const el = box.current!; const ro = new ResizeObserver(() => setScale(el.clientWidth / SPACE.w)); ro.observe(el); return () => ro.disconnect(); }, []);
  useEffect(() => {
    if (stage) { const f = requestAnimationFrame(() => void play(stage)); return () => { cancelAnimationFrame(f); token.current++; }; }
    const io = new IntersectionObserver(([e]) => { if (e!.isIntersecting) { io.disconnect(); void play("build"); } }, { threshold: 0.35 });
    io.observe(box.current!);
    return () => { io.disconnect(); token.current++; };
  }, [stage, play]);

  const height = (id: string) => size[id] ?? 150;
  return (
    <div className="overflow-hidden rounded-2xl border bg-bg text-left shadow-pop">
      <div className="flex items-center gap-3 border-b bg-surface px-3 py-2.5 sm:px-4"><p className="min-w-0 flex-1 truncate text-sm" aria-label={prompt}><span className="text-faint">You: </span>{typed}{typed.length < prompt.length && <span className="ml-px inline-block h-4 w-0.5 translate-y-0.5 bg-brand" />}</p><button className="btn btn-main btn-sm" disabled={busy} onClick={() => void play("run")}>{busy ? <Spinner className="size-3.5" /> : <Play className="size-3.5 fill-current" />}Run</button></div>
      <div ref={box} className="relative" style={{ height: SPACE.h * scale, backgroundImage: "radial-gradient(var(--dots) 1.2px, transparent 1.2px)", backgroundSize: `${22 * scale}px ${22 * scale}px` }}>
        <div className="absolute left-0 top-0 origin-top-left" style={{ width: SPACE.w, height: SPACE.h, transform: `scale(${scale})` }}
          onPointerMove={(e) => { const d = drag.current; if (!d) return; const r = box.current!.getBoundingClientRect(); setPos((p) => ({ ...p, [d.id]: { x: Math.max(0, Math.min(SPACE.w - W, (e.clientX - r.x) / scale - d.dx)), y: Math.max(0, Math.min(SPACE.h - 80, (e.clientY - r.y) / scale - d.dy)) } })); }} onPointerUp={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }}>
          <svg width={SPACE.w} height={SPACE.h} className="absolute inset-0" aria-hidden="true">{demo.wires.map(([a, b, t]) => { const p = pos[a]!, q = pos[b]!, x1 = p.x + W, y1 = p.y + height(a) / 2, x2 = q.x, y2 = q.y + height(b) / 2, m = Math.max(40, (x2 - x1) / 2), hidden = state[a] === "hidden" || state[b] === "hidden", on = state[b] === "running"; return <path key={a + b} d={`M${x1} ${y1}C${x1 + m} ${y1} ${x2 - m} ${y2} ${x2} ${y2}`} fill="none" stroke={`var(--t-${t})`} strokeWidth={on ? 2.6 : 1.8} pathLength={on ? undefined : 1} style={{ opacity: hidden ? 0 : on ? 1 : 0.6, strokeDasharray: on ? "8 6" : 1, strokeDashoffset: hidden ? 1 : 0, transition: "stroke-dashoffset .5s ease-out, opacity .3s", animation: on ? "flow .5s linear infinite" : undefined }} />; })}</svg>
          {demo.nodes.map((n) => { const s = state[n.id]!, p = pos[n.id]!, show = s === "done" || s === "saved"; return (
            <div key={n.id} ref={(el) => { if (el && el.offsetHeight !== size[n.id]) setSize((z) => (z[n.id] === el.offsetHeight ? z : { ...z, [n.id]: el.offsetHeight })); }} onPointerDown={(e) => { const r = box.current!.getBoundingClientRect(); drag.current = { id: n.id, dx: (e.clientX - r.x) / scale - p.x, dy: (e.clientY - r.y) / scale - p.y }; }}
              className={`absolute cursor-grab touch-none select-none rounded-xl border bg-surface transition-[opacity,scale,border-color] duration-300 active:cursor-grabbing ${s === "running" ? "border-brand" : "border-line-strong"}`} style={{ width: n.w ?? W, left: p.x, top: p.y, opacity: s === "hidden" ? 0 : 1, scale: s === "hidden" ? 0.92 : 1 }}>
              <div className="flex h-9 items-center justify-between gap-2 border-b px-3 text-[12.5px] font-semibold"><span className="truncate">{n.title}</span>{s === "running" ? <Spinner className="size-3 text-brand-text" /> : s === "saved" ? <span className="flex items-center gap-1 font-normal text-faint"><Zap className="size-3" />Saved</span> : show && n.ms > 0 ? <span className="flex items-center gap-1 font-normal text-ok"><Check className="size-3" />{n.ms < 1000 ? `${n.ms} ms` : `${(n.ms / 1000).toFixed(1)} s`}</span> : null}</div>
              <div className="p-2.5">{n.images ? <div className={`grid gap-1.5 ${n.images.length > 1 ? "grid-cols-3" : ""}`}>{n.images.map((src) => (show || n.ms === 0 ? /* eslint-disable-next-line @next/next/no-img-element */ <img key={src} src={src} alt="" draggable={false} className={`w-full rounded-md object-cover ${n.images!.length > 1 ? "aspect-[4/5]" : "h-28"}`} /> : <div key={src} className={`rounded-md ${s === "running" ? "skeleton" : "bg-raised"} ${n.images!.length > 1 ? "aspect-[4/5]" : "h-28"}`} />))}</div> : show || n.ms === 0 ? <p className="line-clamp-4 whitespace-pre-line text-[12.5px] leading-snug text-dim">{n.text}</p> : <div className="space-y-2 py-1"><div className={`h-2.5 rounded ${s === "running" ? "skeleton" : "bg-raised"}`} /><div className={`h-2.5 w-3/4 rounded ${s === "running" ? "skeleton" : "bg-raised"}`} /></div>}</div>
            </div>); })}
        </div>
      </div>
    </div>
  );
}
