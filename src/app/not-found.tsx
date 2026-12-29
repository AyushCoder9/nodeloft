import Link from "next/link";
import { Mark } from "@/ui/logo";
export default function NotFound() { return <main className="grid min-h-dvh place-items-center px-4 text-center"><div><Mark size={44} className="mx-auto" /><h1 className="mt-6 text-3xl font-semibold">This wire leads nowhere</h1><p className="mt-2 text-dim">The page was moved, deleted or is private.</p><Link href="/home" className="btn btn-main mt-6">Back to Nodeloft</Link></div></main>; }
