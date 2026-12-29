import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { workflowInterface } from "@/nodes/defs";
import { getMe } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { findApp } from "@/server/workflows";
import { AppRunner } from "@/site/app-runner";
import { SiteHeader } from "@/site/chrome";

type P = { params: Promise<{ slug: string }> };
const load = cache(async (slug: string) => { const me = await getMe(), app = await findApp(slug, me?.id).catch(() => null); if (!app) return null; const db = await getDb(), [u] = await db.select({ name: schema.user.name }).from(schema.user).where(eq(schema.user.id, app.ownerId)).limit(1); return { app, me, author: u?.name ?? "Someone" }; });
export async function generateMetadata({ params }: P): Promise<Metadata> { const d = await load((await params).slug); return d ? { title: d.app.name, description: d.app.description || `Run ${d.app.name} on Nodeloft.`, robots: d.app.visibility === "gallery" ? undefined : { index: false }, openGraph: { title: d.app.name, description: d.app.description || "Made with Nodeloft", ...(d.app.cover && { images: [d.app.cover.startsWith("tpl_") ? `/templates/files/${d.app.cover.slice(4)}` : `/f/${d.app.cover}`] }) } } : { title: "Not found" }; }
export default async function Page({ params }: P) {
  const d = await load((await params).slug);
  if (!d) notFound();
  const { app } = d, io = workflowInterface(app.graph), feeds: Record<string, string[]> = {};
  for (const e of app.graph.edges) { (feeds[`${e.to}:${e.toPort}`] ??= []).push(e.from); (feeds[e.to] ??= []).push(e.from); }
  return <><SiteHeader /><main><AppRunner app={{ slug: app.slug, name: app.name, description: app.description, author: d.author, owner: d.me?.id === app.ownerId, results: app.results, feeds, questions: Object.fromEntries(app.graph.nodes.filter((n) => n.type === "logic.approval").map((n) => [n.id, String(n.params.question)])),
    inputs: io.inputs.map((q) => ({ id: q.id, label: q.label, type: q.type, value: q.type === "text" ? (q.node.params.url ?? q.node.params.text) : (q.node.params.asset ?? null) })), outputs: io.outputs.map((o) => ({ id: o.id, label: o.label, node: o.node.id, port: o.id.split(":")[1]! })) }} /></main></>;
}
