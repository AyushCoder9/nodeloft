import type { Metadata } from "next";
import Link from "next/link";
import { GalleryCard } from "@/site/cards";
import { galleryApps } from "@/server/workflows";
export const metadata: Metadata = { title: "Gallery", description: "Workflows published by people using Nodeloft. Try them or remix your own copy." };
export const dynamic = "force-dynamic";
export default async function Page() {
  const apps = await galleryApps();
  return <div className="mx-auto min-h-[60vh] max-w-6xl px-4 py-14 sm:px-6"><h1 className="text-4xl font-semibold sm:text-5xl">Gallery</h1><p className="mt-3 max-w-xl text-lg text-dim">Workflows people chose to share. Try one, or remix it into your own copy.</p>
    {apps.length ? <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{apps.map((a) => <GalleryCard key={a.slug} item={a} />)}</div> : <div className="card mt-10 px-6 py-16 text-center"><p className="text-lg font-semibold">Nothing here yet</p><p className="mx-auto mt-1 max-w-md text-dim">Build a workflow, press Publish and choose Public gallery to be the first.</p><Link href="/templates" className="btn btn-main mt-5">Start from a template</Link></div>}</div>;
}
