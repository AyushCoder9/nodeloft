import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TOOLS, type ToolId } from "@/lib/tools";
import { Tool } from "@/site/tool";
type P = { params: Promise<{ tool: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { return { title: TOOLS[(await params).tool as ToolId]?.title ?? "Tool" }; }
export default async function Page({ params }: P) { const { tool } = await params; if (!(tool in TOOLS)) notFound(); return <Tool key={tool} id={tool as ToolId} />; }
