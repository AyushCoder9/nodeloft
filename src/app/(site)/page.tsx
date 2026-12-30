import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { REPO } from "@/site/chrome";
import { TemplateCard } from "@/site/cards";
import { posterDemo } from "@/site/demo";
import { LiveCanvas } from "@/site/live-canvas";
import { Story } from "@/site/story";
import { TEMPLATES } from "@/templates";
import { PromptBox, StartButton } from "@/ui/start";

export const dynamic = "force-static";
const PROMPT = "Turn this product photo into three ad posters";
const FAQ = [
  ["Is it free?", "Yes. Text, images and speech run on free allowances with a daily limit for each person. When you need more, or want video, add your own provider key and pay that provider directly. Nodeloft adds no charge."],
  ["Do I need an account?", "No. Press Start and you get a guest workspace. Guest files are deleted after 24 hours. Sign in to keep them and to publish to the gallery."],
  ["What happens to my files?", "They are private to you unless you publish them. Text and images you send to a model are processed by that model's provider. The privacy page lists each one."],
  ["Can I use Claude or GPT models?", "Yes, with your own key. It is stored encrypted and only used for your runs."],
  ["What if a run fails half way?", "Finished parts are kept. The failed node says what went wrong, and running again only repeats what is missing."],
] as const;

export default function Home() {
  const demo = posterDemo(), featured = ["content-kit", "storyboard", "captions", "research-brief", "meeting-notes", "brand-kit"].map((id) => TEMPLATES.find((t) => t.id === id)!);
  return <>
    <section className="mx-auto max-w-6xl px-4 pb-20 pt-14 text-center sm:px-6 sm:pt-20">
      <h1 className="mx-auto max-w-3xl text-[2.6rem] font-semibold leading-[1.05] sm:text-6xl">Describe it. Watch it get built.</h1>
      <p className="mx-auto mt-5 max-w-xl text-lg text-dim">Nodeloft turns a sentence into a working AI workflow for text, images and video, on a canvas you can see and change.</p>
      <div className="mx-auto mt-8 max-w-2xl"><PromptBox placeholder="Turn a product photo into three ad posters" /></div>
      <p className="mt-3 text-sm text-faint">No account needed. Free to start. <Link href="/watch" className="text-brand-text underline underline-offset-4">Watch the two-minute tour</Link></p>
      <div className="mt-12"><Suspense><LiveCanvas demo={demo} prompt={PROMPT} /></Suspense></div>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3"><StartButton template="ad-posters" className="btn">Open this workflow<ArrowRight className="size-4" /></StartButton></div>
    </section>
    {/* Each boundary wakes up on its own, so the page answers taps while the rest loads. */}
    <Suspense><Story demo={demo} prompt={PROMPT} /></Suspense>
    <section className="mx-auto max-w-6xl px-4 py-24 sm:px-6"><div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-3xl font-semibold sm:text-4xl">Start from something that works</h2><p className="mt-3 text-lg text-dim">Every template opens with finished results. Change the input and make it yours.</p></div><Link href="/templates" className="btn">All templates<ArrowRight className="size-4" /></Link></div>
      <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3"><Suspense>{featured.map((t) => <TemplateCard key={t.id} template={t} />)}</Suspense></div></section>
    <section className="border-y bg-surface"><div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2"><div><h2 className="text-3xl font-semibold sm:text-4xl">Built in the open</h2><p className="mt-4 max-w-lg text-lg text-dim">One definition per node, one engine for people, agents and the API, and tests that run hundreds of random workflows on every change. Read how it works, or read the code.</p><div className="mt-6 flex flex-wrap gap-3"><Link href="/engineering" className="btn btn-main">How it&apos;s built</Link><a href={REPO} className="btn">View the code</a></div></div>
      <pre tabIndex={0} className="overflow-x-auto rounded-2xl border bg-bg p-5 text-[13px] leading-relaxed text-dim"><code>{`for (const node of plan) {\n  running.set(node.id, (async () => {\n    await Promise.all(needs(node).map(\n      (id) => running.get(id)));\n    results[node.id] = await run(node);\n  })());\n}\n// No levels. No waiting for strangers.`}</code></pre></div></section>
    <section className="mx-auto max-w-3xl px-4 py-24 sm:px-6"><h2 className="text-3xl font-semibold sm:text-4xl">Questions</h2><div className="mt-8 divide-y border-y">{FAQ.map(([q, a]) => <details key={q} className="group py-4"><summary className="flex list-none items-center justify-between gap-4 text-lg font-medium">{q}<span className="text-faint transition-transform group-open:rotate-45" aria-hidden="true">+</span></summary><p className="mt-2 max-w-2xl text-dim">{a}</p></details>)}</div></section>
    <section className="mx-auto max-w-3xl px-4 pb-28 text-center sm:px-6"><h2 className="text-3xl font-semibold sm:text-5xl">What will you build?</h2><div className="mt-8"><PromptBox /></div></section>
  </>;
}
