"use client";
import { FolderOpen, Home, ImagePlus, LayoutTemplate, LogOut, Menu, Settings, Sparkles, Store, Clapperboard, Wand2, Workflow, X, ZoomIn } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api, showError } from "./client";
import { Logo } from "./logo";
import { ThemeButton } from "./theme";

const MAIN = [["Home", "/home", Home], ["Workflows", "/workflows", Workflow], ["Assets", "/assets", FolderOpen], ["Templates", "/templates", LayoutTemplate], ["Gallery", "/gallery", Store]] as const;
const TOOLS = [["Image", "/tools/image", ImagePlus], ["Edit", "/tools/edit", Wand2], ["Enhance", "/tools/enhance", ZoomIn], ["Video", "/tools/video", Clapperboard]] as const;

export function AppShell({ me, children }: { me: { name: string; email: string; image?: string | null; guest: boolean }; children: React.ReactNode }) {
  const path = usePathname(), [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const row = ([t, h, I]: (typeof MAIN)[number] | (typeof TOOLS)[number]) => <Link key={h} href={h} aria-current={path === h ? "page" : undefined} className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${path === h ? "bg-raised font-medium" : "text-dim hover:bg-raised/60 hover:text-fg"}`}><I className="size-4" />{t}</Link>;
  const side = (
    <div className="flex h-full flex-col p-3"><Link href="/home" className="mb-5 px-3 pt-2" aria-label="Nodeloft"><Logo /></Link><nav aria-label="Main" className="space-y-0.5">{MAIN.map(row)}</nav><p className="mb-1 mt-6 px-3 text-xs font-medium text-faint">Tools</p><nav aria-label="Tools" className="space-y-0.5">{TOOLS.map(row)}</nav>
      <div className="mt-auto space-y-2">{me.guest && <div className="card p-3 text-sm"><p className="font-medium">You are a guest</p><p className="mt-0.5 text-dim">Sign in to keep your files after 24 hours.</p><Link href="/login?keep=1" className="btn btn-sm mt-2.5 w-full">Sign in</Link></div>}
        <div className="flex items-center gap-1 px-1"><Link href="/settings" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-2 text-sm hover:bg-raised"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-strong text-xs font-semibold text-white">{me.name.slice(0, 1).toUpperCase()}</span><span className="truncate">{me.name}</span><Settings className="ml-auto size-4 shrink-0 text-faint" /></Link><ThemeButton />{!me.guest && <button className="btn btn-quiet btn-icon" aria-label="Sign out" title="Sign out" onClick={() => void api("/api/auth/sign-out", { body: {} }).then(() => location.assign("/"), showError)}><LogOut className="size-4" /></button>}</div></div></div>
  );
  return (
    <div className="min-h-dvh md:pl-60"><aside className="fixed inset-y-0 left-0 hidden w-60 overflow-y-auto border-r bg-surface md:block">{side}</aside>
      <header className="flex h-14 items-center justify-between border-b bg-surface px-4 md:hidden"><Link href="/home"><Logo size={22} /></Link><button className="btn btn-quiet btn-icon" aria-label="Open menu" onClick={() => setOpen(true)}><Menu className="size-5" /></button></header>
      {open && <div className="fixed inset-0 z-50 md:hidden"><button className="absolute inset-0 bg-black/60" aria-label="Close menu" onClick={() => setOpen(false)} /><div className="absolute inset-y-0 left-0 w-72 overflow-y-auto border-r bg-surface">{side}<button className="btn btn-quiet btn-icon absolute right-2 top-3" aria-label="Close menu" onClick={() => setOpen(false)}><X className="size-5" /></button></div></div>}
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8">{children}</main></div>
  );
}
export { Sparkles };
