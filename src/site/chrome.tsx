import Link from "next/link";
import { Logo } from "@/ui/logo";
import { ThemeButton } from "@/ui/theme";

export const REPO = "https://github.com/AyushCoder9/nodeloft";
const LINKS = [["Templates", "/templates"], ["Gallery", "/gallery"], ["Docs", "/docs"], ["How it's built", "/engineering"]] as const;
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-bg/90 backdrop-blur-sm"><div className="mx-auto flex h-15 max-w-6xl items-center gap-1 px-4 sm:px-6">
      <Link href="/" aria-label="Nodeloft home" className="mr-4"><Logo /></Link><nav aria-label="Main" className="hidden gap-1 md:flex">{LINKS.map(([t, h]) => <Link key={h} href={h} className="btn btn-quiet btn-sm">{t}</Link>)}</nav>
      <div className="ml-auto flex items-center gap-1.5"><ThemeButton /><Link href="/login" className="btn btn-quiet btn-sm hidden sm:inline-flex">Sign in</Link><Link href="/home" className="btn btn-main btn-sm">Open Nodeloft</Link></div></div></header>
  );
}
export function SiteFooter() {
  return (
    <footer className="border-t"><div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6 md:flex-row md:justify-between"><div><Logo /><p className="mt-3 max-w-xs text-sm text-dim">A canvas for AI workflows. Free to use, with open code.</p></div>
      <nav aria-label="Footer" className="grid grid-cols-2 gap-x-12 gap-y-2 text-sm text-dim sm:grid-cols-3">{[...LINKS, ["Watch the tour", "/watch"], ["API", "/docs#api"], ["Privacy", "/privacy"], ["GitHub", REPO]].map(([t, h]) => <Link key={h} href={h!} className="hover:text-fg">{t}</Link>)}</nav></div></footer>
  );
}
