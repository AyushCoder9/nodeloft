import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import { env } from "@/server/env";
import { Toasts } from "@/ui/parts";
import "./globals.css";

const description = "Turn a sentence into a working AI workflow for text, images and video. Run it, change it, and share it as an app, an API or a tool for Claude.";
export const metadata: Metadata = {
  metadataBase: new URL(env.url), title: { default: "Nodeloft: describe it, watch it get built", template: "%s · Nodeloft" }, description, applicationName: "Nodeloft",
  openGraph: { siteName: "Nodeloft", type: "website", title: "Describe it. Watch it get built.", description, url: "/" }, twitter: { card: "summary_large_image", title: "Describe it. Watch it get built.", description },
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: dark)", color: "#0a0a0a" }, { media: "(prefers-color-scheme: light)", color: "#f7f7f8" }], width: "device-width", initialScale: 1 };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("theme");if(t)document.documentElement.dataset.theme=t}catch(e){}` }} /></head>
      <body className="min-h-dvh">{children}<Toasts /></body>
    </html>
  );
}
