"use client";
import { useRef, useState } from "react";
import chapters from "./tour.json";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** The product tour. Each chapter jumps to its place and doubles as the transcript. */
export function Tour() {
  const video = useRef<HTMLVideoElement>(null), [now, setNow] = useState(-1), jump = (at: number) => { const v = video.current; if (!v) return; v.currentTime = at + 0.05; void v.play().catch(() => {}); v.scrollIntoView({ block: "nearest", behavior: "smooth" }); };
  return (
    <>
      <video ref={video} controls playsInline preload="metadata" poster="/video/poster.jpg" width={1920} height={1080} className="aspect-video h-auto w-full rounded-2xl border bg-black shadow-pop" aria-label="Nodeloft product tour" onTimeUpdate={(e) => { const t = e.currentTarget.currentTime, i = t ? chapters.findLastIndex((c) => t >= c.at) : -1; setNow(i); }}>
        <source src="/video/nodeloft-walkthrough.mp4" type="video/mp4" /><track kind="captions" src="/video/captions.vtt" srcLang="en" label="English" />
      </video>
      <ol className="mt-10 grid gap-x-10 gap-y-2 md:grid-cols-2">{chapters.map((c, i) => <li key={c.title}><button onClick={() => jump(c.at)} aria-current={now === i ? "true" : undefined} className={`w-full rounded-xl px-4 py-3 text-left hover:bg-raised ${now === i ? "bg-raised" : ""}`}><span className="flex items-baseline justify-between gap-4 font-medium">{c.title}<span className="text-sm tabular-nums text-dim">{clock(c.at)}</span></span><span className="mt-1 block text-sm text-dim">{c.text}</span></button></li>)}</ol>
    </>
  );
}
