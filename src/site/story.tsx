"use client";
import { Check, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Mark } from "@/ui/logo";
import { type Demo, LiveCanvas } from "./live-canvas";

const STEPS = [
  { id: "say", title: "Say what you want", text: "Write it the way you would tell a colleague. An agent picks the right nodes, joins them, checks its own work and shows you a preview. Nothing changes until you accept." },
  { id: "run", title: "Watch it run", text: "Each node starts the moment its inputs are ready, so slow parts never hold up fast ones. Text appears as it is written. Close the tab and the run carries on." },
  { id: "change", title: "Change one thing", text: "Edit one node and only that part runs again. Everything else is reused, so trying ideas is quick and does not use up your allowance." },
  { id: "compare", title: "Compare before you choose", text: "Run the same node with several models or prompts at once. See results, time and size side by side, then keep the best." },
  { id: "share", title: "Share it as anything", text: "Publish once. People get a simple app page, developers get an API, and Claude gets a new tool. All three run the same workflow." },
] as const;

function Compare({ images }: { images: string[] }) {
  return <div className="grid h-full grid-cols-3 items-center gap-3 rounded-2xl border bg-bg p-4 sm:gap-4 sm:p-6">{images.map((src, i) => <figure key={src} className={`overflow-hidden rounded-xl border bg-surface ${i === 1 ? "border-brand ring-2 ring-brand/35" : ""}`}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={src} alt={`Variant ${"ABC"[i]}`} loading="lazy" className="aspect-[4/5] w-full object-cover" /><figcaption className="flex items-center justify-between px-2.5 py-2 text-xs"><span>Variant {"ABC"[i]}</span>{i === 1 && <span className="flex items-center gap-1 text-brand-text"><Check className="size-3" />Picked</span>}</figcaption></figure>)}</div>;
}
function Share({ poster, photo }: { poster: string; photo: string }) {
  return (
    <div className="grid h-full gap-4 rounded-2xl border bg-bg p-4 sm:grid-cols-[.8fr_1fr] sm:p-6">
      <div className="mx-auto w-full max-w-56 rounded-3xl border border-line-strong bg-surface p-3.5"><p className="text-sm font-semibold">Poster maker</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo} alt="" loading="lazy" className="mt-3 h-20 w-full rounded-lg object-cover" /><div className="mt-2 h-7 rounded-md border" /><div className="mt-2 rounded-lg bg-brand-strong py-1.5 text-center text-xs font-medium text-white">Run</div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={poster} alt="Poster made by the app" loading="lazy" className="mt-3 w-full rounded-lg" /></div>
      <div className="flex min-w-0 flex-col justify-center gap-4"><pre className="overflow-x-auto rounded-xl border bg-surface p-3.5 text-[11.5px] leading-relaxed text-dim"><code>{`POST /api/v1/apps/poster-maker\n{\n  "inputs": {\n    "Product photo": "https://…",\n    "Brief": "A calm ceramic mug"\n  }\n}`}</code></pre>
        <div className="rounded-xl border bg-surface p-3.5 text-[13px]"><p className="text-dim">Make posters for our new mug</p><p className="mt-2 flex items-center gap-2 font-medium"><Mark size={16} />Used Poster maker</p></div></div>
    </div>
  );
}

/** One workflow, followed from sentence to shared app. The picture stays in view while the text scrolls. */
export function Story({ demo, prompt }: { demo: Demo; prompt: string }) {
  const [active, setActive] = useState(0), refs = useRef<(HTMLElement | null)[]>([]), posters = demo.nodes.find((n) => n.id === "poster")!.images!, photo = demo.nodes.find((n) => n.id === "photo")!.images![0]!;
  useEffect(() => { const io = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i)); }, { rootMargin: "-45% 0px -45% 0px" }); refs.current.forEach((r) => r && io.observe(r)); return () => io.disconnect(); }, []);
  const three = [0, 1, 2].map((i) => posters[i] ?? posters[0]!), step = STEPS[active]!.id;
  const picture = (id: string) => (id === "compare" ? <Compare images={three} /> : id === "share" ? <Share poster={three[1]!} photo={photo} /> : <LiveCanvas demo={demo} prompt={prompt} stage={id === "say" ? "build" : id === "run" ? "run" : "change"} />);
  return (
    <section className="mx-auto grid max-w-6xl gap-x-14 px-4 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
      <div>{STEPS.map((s, i) => <article key={s.id} data-i={i} ref={(el) => { refs.current[i] = el; }} className={`py-12 transition-opacity duration-300 lg:flex lg:min-h-[72vh] lg:flex-col lg:justify-center lg:py-0 ${active === i ? "" : "lg:opacity-40"}`}><h2 className="text-3xl font-semibold sm:text-4xl">{s.title}</h2><p className="mt-4 max-w-md text-lg text-dim">{s.text}</p>{s.id === "change" && <p className="mt-4 flex items-center gap-2 text-sm text-dim"><Zap className="size-4 text-brand-text" />“Saved” marks what was reused</p>}<div className="mt-8 lg:hidden">{Math.abs(active - i) <= 1 ? picture(s.id) : <div className="aspect-[2/1] rounded-2xl border" />}</div></article>)}</div>
      <div className="hidden lg:block"><div className="sticky top-0 flex h-screen items-center"><div key={step === "say" || step === "run" || step === "change" ? "canvas" : step} className="w-full animate-[rise_.35s_ease-out]">{picture(step)}</div></div></div>
    </section>
  );
}
