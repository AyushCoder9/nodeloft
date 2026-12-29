"use client";
import { useEffect } from "react";
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) { useEffect(() => console.error(error), [error]); return <main className="grid min-h-dvh place-items-center px-4 text-center"><div><h1 className="text-3xl font-semibold">Something broke on this page</h1><p className="mt-2 text-dim">Your saved work is safe.{error.digest && ` Reference: ${error.digest}`}</p><button className="btn btn-main mt-6" onClick={reset}>Try again</button></div></main>; }
