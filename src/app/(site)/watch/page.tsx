import type { Metadata } from "next";
import { env } from "@/server/env";
import { Tour } from "@/site/tour";
import { StartButton } from "@/ui/start";

export const dynamic = "force-static";
const title = "Watch the tour", description = "Nodeloft in under two minutes: ask for a workflow, watch the agent build it, change one thing and share it as an app, an API or a tool for Claude.", file = "/video/nodeloft-walkthrough.mp4", poster = { url: "/video/poster.jpg", width: 1920, height: 1080, alt: "A sentence turned into a workflow of connected nodes" };
export const metadata: Metadata = {
  title, description, alternates: { canonical: "/watch" },
  openGraph: { siteName: "Nodeloft", type: "video.other", title: "Nodeloft in under two minutes", description, url: "/watch", images: [poster], videos: [{ url: env.url + file, type: "video/mp4", width: 1920, height: 1080 }] },
  twitter: { card: "summary_large_image", title: "Nodeloft in under two minutes", description, images: [poster] },
};

export default function Watch() {
  return (
    <section className="mx-auto max-w-5xl px-4 pb-24 pt-12 sm:px-6">
      <h1 className="text-4xl font-semibold sm:text-5xl">Nodeloft in under two minutes</h1><p className="mb-8 mt-4 max-w-2xl text-lg text-dim">After the animated opening, everything is the real product with real AI results. Longer waits are sped up and marked.</p>
      <Tour />
      <div className="mt-12 flex flex-wrap items-center gap-3"><StartButton template="ad-posters" className="btn btn-main">Try it now</StartButton><a href={file} download className="btn">Download the video</a></div>
      <p className="mt-8 text-sm text-faint">Music: “Happy Beats / Business Moves Vol. 12” by Sascha Ende, <a className="underline" href="https://ende.app">ende.app</a>, <a className="underline" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, shortened and mixed under the voice.</p>
    </section>
  );
}
