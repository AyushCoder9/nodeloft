import { applyAll, type Command } from "@/engine/commands";
import { EMPTY_GRAPH, type Graph } from "@/engine/types";
import type { FileValue } from "@/ui/client";

/** The tool pages are one-node workflows. They run on the same engine and can be opened on the canvas. */
export const TOOLS = {
  image: { title: "Image", line: "Describe a picture and make it.", node: "ai.image", file: null, params: ["ratio", "model"], prompt: "A paper lantern festival on a quiet river, long exposure" },
  edit: { title: "Edit", line: "Change a photo with a written instruction.", node: "ai.edit", file: "images", params: ["ratio", "model"], prompt: "Make it a rainy evening with warm lights" },
  enhance: { title: "Enhance", line: "Enlarge and sharpen an image, up to 4096 pixels.", node: "image.upscale", file: "image", params: ["scale", "sharpen", "denoise"], prompt: null },
  video: { title: "Video", line: "Make a short clip. This one needs your own Google key.", node: "ai.video", file: null, params: ["ratio", "seconds", "model"], prompt: "Slow push in on a ceramic mug, steam rising, morning light" },
} as const;
export type ToolId = keyof typeof TOOLS;

export function toolGraph(id: ToolId, params: Record<string, unknown>, file: FileValue | null): Graph {
  const t = TOOLS[id], list: Command[] = [{ do: "add", id: "make", type: t.node, params, x: file ? 380 : 0 }, { do: "add", id: "out", type: "output", title: t.title, x: file ? 760 : 380 }, { do: "connect", from: "make", fromPort: id === "video" ? "video" : "image", to: "out", toPort: id === "video" ? "video" : "image" }];
  if (t.file && file) list.push({ do: "add", id: "file", type: "input.image", params: { asset: file }, exposed: true }, { do: "connect", from: "file", fromPort: "image", to: "make", toPort: t.file });
  return applyAll(EMPTY_GRAPH, list);
}
