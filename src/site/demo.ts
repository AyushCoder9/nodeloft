import { isMedia, toText } from "@/nodes/defs";
import { SAMPLE, templateById } from "@/templates";
import { templateResults } from "@/templates/results";
import type { Demo } from "./live-canvas";

const url = (a: string) => `/templates/files/${a.slice(4)}`;
/** The home page shows the "ad posters" template with its real saved results and timings. */
export function posterDemo(): Demo {
  const t = templateById("ad-posters")!, r = templateResults("ad-posters"), images = (id: string) => Object.values(r[id]?.outputs ?? {}).flat().filter(isMedia).map((v) => url(v.asset)), ms = (id: string) => Math.max(1, r[id]?.ms ?? 1), brief = String(t.graph.nodes.find((n) => n.id === "brief")!.params.text);
  return {
    nodes: [
      { id: "photo", title: "Product photo", type: "image", x: 30, y: 40, images: [url(SAMPLE.mug.asset)], ms: 0 }, { id: "brief", title: "Brief", type: "text", x: 30, y: 300, text: brief, ms: 0 },
      { id: "scene", title: "New scene", type: "image", x: 312, y: 50, images: images("scene").length ? images("scene") : [url(SAMPLE.mug.asset)], ms: ms("scene") },
      { id: "lines", title: "Three headlines", type: "text", x: 312, y: 310, text: (r.lines?.outputs.items ?? []).map(toText).join("\n") || "Headlines appear here", ms: ms("lines") },
      { id: "poster", title: "Three posters", type: "image", x: 610, y: 105, w: 420, images: images("poster").length ? images("poster") : [url(SAMPLE.mug.asset)], ms: ms("poster") },
    ],
    wires: [["photo", "scene", "image"], ["brief", "lines", "text"], ["scene", "poster", "image"], ["lines", "poster", "text"]],
  };
}
