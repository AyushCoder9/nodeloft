import type { Metadata } from "next";
import Link from "next/link";
import { env } from "@/server/env";
import { getMe } from "@/server/auth";
import { Logo } from "@/ui/logo";
import { LoginButtons } from "./buttons";
export const metadata: Metadata = { title: "Sign in" };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const q = await searchParams, me = await getMe(), next = q.next?.startsWith("/") && !q.next.startsWith("//") && !q.next.includes("\\") ? q.next : "/home";
  return <main className="grid min-h-dvh place-items-center px-4"><div className="w-full max-w-sm text-center"><Link href="/" className="inline-block"><Logo size={30} /></Link><h1 className="mt-8 text-2xl font-semibold">{me?.guest ? "Keep your work" : "Welcome"}</h1><p className="mt-2 text-dim">{me?.guest ? "Sign in and everything you made as a guest moves to your account." : "Start right away as a guest, or sign in to keep your files."}</p>{q.error && <p className="mt-4 rounded-lg bg-bad-soft p-3 text-sm text-bad">Signing in did not work. Please try again.</p>}<div className="mt-7"><LoginButtons github={Boolean(env.github)} google={Boolean(env.google)} guest={!me} next={next} /></div><p className="mt-6 text-xs text-faint">By continuing you accept the <Link href="/privacy" className="underline">privacy notes</Link>.</p></div></main>;
}
