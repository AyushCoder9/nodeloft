"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Spinner } from "@/ui/parts";
import type { EditorProps } from "./editor";

const Editor = dynamic(() => import("./editor").then((m) => m.Editor), { ssr: false, loading: () => <div className="grid h-dvh place-items-center"><Spinner className="size-6" /></div> });
/** Hands over the sentence typed on the home page, once. */
export function EditorPage(p: EditorProps) {
  const [prompt] = useState(() => { if (typeof window === "undefined") return undefined; try { const k = `prompt:${p.workflow.id}`, v = sessionStorage.getItem(k) ?? undefined; sessionStorage.removeItem(k); return v; } catch { return undefined; } });
  return <Editor {...p} prompt={prompt} />;
}
