import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { needMe } from "@/server/auth";
import { myWorkflow } from "@/server/workflows";
import { EditorPage } from "@/editor/page";
export const metadata: Metadata = { title: "Editor", robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, me = await needMe();
  const w = await myWorkflow(id, me.id).catch(() => null);
  if (!w) notFound();
  return <EditorPage key={id} guest={me.guest} workflow={{ id, name: w.name, graph: w.graph, rev: w.rev, results: w.results }} />;
}
