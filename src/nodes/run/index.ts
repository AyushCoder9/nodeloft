import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import type { PlanNode } from "@/engine/graph";
import type { PortValues, Value } from "@/engine/types";
import { askText, makeImage, makeVideo, speak, transcribe } from "@/server/ai";
import { bytesOf, saveResult } from "@/server/assets";
import { Problem } from "@/server/problem";
import type { Payer } from "@/server/limits";
import { readPage } from "@/server/net";
import { toText } from "../defs";
import { runAgentNode } from "./agent-node";
import { extractFrames } from "./frames";

export interface RunContext {
  who: Payer;
  node: PlanNode;
  inputs: PortValues;
  /** Which item this is, when the node runs once per item of a list. */
  item: number;
  onDelta: (text: string) => void | Promise<void>;
}
export interface RunResult { outputs: PortValues; tokens?: number; model?: string }
type Runner = (c: RunContext) => Promise<RunResult>;

const text = (s: string): Value => ({ t: "text", text: s });
/** A setting, or the wire connected to the port with the same name. The wire wins. */
const arg = (c: RunContext, id: string) => { const v = c.inputs[id]; return v?.length ? v.map(toText).join("\n\n") : String(c.node.params[id] ?? ""); };
const num = (c: RunContext, id: string, fallback: number) => { const n = Number(c.node.params[id]); return Number.isFinite(n) ? n : fallback; };
const need = (c: RunContext, id: string, what: string) => { const s = arg(c, id).trim(); if (!s) throw new Problem(422, `This node received no ${what}.`); return s; };
const picture = async (c: RunContext, id = "image") => { const v = c.inputs[id]?.[0]; if (!v) throw new Problem(422, "This node received no image."); return (await bytesOf(v, c.who.id)).bytes; };
const pictures = (c: RunContext, id: string) => Promise.all((c.inputs[id] ?? []).map(async (v) => (await bytesOf(v, c.who.id)).bytes));
const save = (c: RunContext, bytes: Buffer, mime: string, info: { prompt?: string; model?: string; seconds?: number } = {}) =>
  saveResult(c.who, bytes, mime, { name: c.node.title.slice(0, 60), seconds: info.seconds, madeWith: { node: c.node.type, prompt: info.prompt?.slice(0, 500), model: info.model } });
const seedOf = (c: RunContext) => (c.node.roll ? c.node.roll * 97 + c.item : c.item ? c.item : undefined);
const withContext = (c: RunContext, prompt: string) => { const ctx = c.inputs.context?.map(toText).filter(Boolean) ?? []; return ctx.length ? `${prompt}\n\n${ctx.map((t, i) => `<input${ctx.length > 1 ? ` number="${i + 1}"` : ""}>\n${t}\n</input>`).join("\n\n")}` : prompt; };

const FONT = path.join(process.cwd(), "node_modules/geist/dist/fonts/geist-sans/Geist-Bold.ttf");
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
async function drawn(s: string, color: string, width: number, size: number) {
  return sharp({ text: { text: `<span foreground="${color}">${xml(s)}</span>`, font: `Geist ${Math.round(size)}`, fontfile: FONT, width: Math.round(width), rgba: true, wrap: "word-char", dpi: 72 } }).png().toBuffer({ resolveWithObject: true });
}

export const RUNNERS: Record<string, Runner> = {
  "input.web": async (c) => ({ outputs: { text: [text(await readPage(need(c, "url", "web address")))] } }),

  "ai.text": async (c) => {
    const images = await pictures(c, "images"), own = arg(c, "prompt").trim(), prompt = withContext(c, own || (images.length ? "Describe what you see." : "Summarise the input."));
    const r = await askText(c.who, { model: arg(c, "model") || "auto", prompt, system: arg(c, "system"), images, temperature: num(c, "temperature", 0.7), maxTokens: num(c, "maxTokens", 2048), onDelta: c.onDelta });
    return { outputs: { text: [text(r.text.trim())] }, tokens: r.tokens, model: r.model };
  },

  "ai.list": async (c) => {
    const n = num(c, "count", 3), images = await pictures(c, "images");
    const prompt = `${withContext(c, need(c, "prompt", "prompt"))}\n\nReturn exactly ${n} items as JSON: {"items": ["first", "second"]}. Each item is one complete string. Return only the JSON.`;
    const r = await askText(c.who, { model: arg(c, "model") || "auto", prompt, images, temperature: 0.8, maxTokens: 4096 });
    let items: string[] = [];
    try { const j = JSON.parse(r.text.slice(r.text.indexOf("{"), r.text.lastIndexOf("}") + 1)) as { items?: unknown[] }; items = (j.items ?? []).map((x) => (typeof x === "string" ? x : Object.values(x as object).join(": "))); } catch { items = r.text.split("\n").map((s) => s.replace(/^\s*(?:[-*]|\d+[.)])\s+/, "").trim()).filter(Boolean); }
    if (!items.length) throw new Problem(502, "The model did not return a list.", "Run the node again or reword the prompt.");
    return { outputs: { items: items.slice(0, n).map(text) }, tokens: r.tokens, model: r.model };
  },

  "ai.image": async (c) => {
    const prompt = [need(c, "prompt", "prompt"), arg(c, "style").trim()].filter(Boolean).join(". "), model = arg(c, "model");
    const r = await makeImage(c.who, { model, prompt, ratio: arg(c, "ratio"), seed: seedOf(c) });
    return { outputs: { image: [await save(c, r.bytes, r.mime, { prompt, model: r.model })] }, model: r.model };
  },
  "ai.edit": async (c) => {
    const prompt = need(c, "prompt", "instruction"), images = await pictures(c, "images");
    const r = await makeImage(c.who, { model: arg(c, "model"), prompt, ratio: arg(c, "ratio"), images, seed: seedOf(c) });
    return { outputs: { image: [await save(c, r.bytes, r.mime, { prompt, model: r.model })] }, model: r.model };
  },
  "ai.video": async (c) => {
    const prompt = need(c, "prompt", "prompt"), seconds = num(c, "seconds", 5);
    const r = await makeVideo(c.who, { model: arg(c, "model"), prompt, ratio: arg(c, "ratio"), seconds, image: c.inputs.image?.length ? await picture(c) : undefined });
    return { outputs: { video: [await save(c, r.bytes, r.mime, { prompt, model: r.model, seconds })] }, model: r.model };
  },
  "ai.speech": async (c) => { const t = need(c, "text", "text"), r = await speak(c.who, { text: t, voice: arg(c, "voice"), tone: arg(c, "tone") }); return { outputs: { audio: [await save(c, r.bytes, r.mime, { prompt: t, model: r.model })] }, model: r.model }; },
  "ai.transcribe": async (c) => {
    const v = c.inputs.audio?.[0];
    if (!v) throw new Problem(422, "This node received no audio.");
    const r = await transcribe(c.who, (await bytesOf(v, c.who.id)).bytes);
    return { outputs: { text: [text(r.text)] }, model: r.model };
  },
  "ai.agent": async (c) => runAgentNode(c, withContext(c, need(c, "goal", "goal"))),

  "image.crop": async (c) => {
    const src = sharp(await picture(c)).rotate(), { data, info } = await src.toBuffer({ resolveWithObject: true }), pct = (id: string, d: number) => Math.min(100, Math.max(0, num(c, id, d))) / 100;
    const left = Math.min(info.width - 1, Math.round(pct("x", 0) * info.width)), top = Math.min(info.height - 1, Math.round(pct("y", 0) * info.height));
    const width = Math.max(1, Math.min(info.width - left, Math.round(pct("width", 100) * info.width))), height = Math.max(1, Math.min(info.height - top, Math.round(pct("height", 100) * info.height)));
    return { outputs: { image: [await save(c, await sharp(data).extract({ left, top, width, height }).webp({ quality: 92 }).toBuffer(), "image/webp")] } };
  },
  "image.resize": async (c) => {
    const f = (["webp", "png", "jpeg"].includes(arg(c, "format")) ? arg(c, "format") : "webp") as "webp" | "png" | "jpeg";
    const bytes = await sharp(await picture(c)).rotate().resize(num(c, "width", 1080), num(c, "height", 1080), { fit: arg(c, "fit") === "contain" ? "inside" : "cover", position: "attention" }).toFormat(f, { quality: 90 }).toBuffer();
    return { outputs: { image: [await save(c, bytes, `image/${f}`)] } };
  },
  "image.upscale": async (c) => {
    const src = await picture(c), scale = arg(c, "scale") === "4" ? 4 : 2, m = await sharp(src).rotate().toBuffer({ resolveWithObject: true });
    const by = Math.min(scale, 4096 / Math.max(m.info.width, m.info.height)), s = num(c, "sharpen", 50) / 100;
    if (by <= 1) throw new Problem(422, "This image is already at the largest supported size (4096 px).");
    let img = sharp(m.data);
    if (c.node.params.denoise) img = img.median(3);
    img = img.resize(Math.round(m.info.width * by), Math.round(m.info.height * by), { kernel: "lanczos3" });
    if (s > 0) img = img.sharpen({ sigma: 0.8 + s * 0.8, m1: 0.4 * s, m2: 2.4 * s });
    return { outputs: { image: [await save(c, await img.webp({ quality: 92 }).toBuffer(), "image/webp")] } };
  },
  "image.text": async (c) => {
    const base = await sharp(await picture(c)).rotate().toBuffer({ resolveWithObject: true }), { width: w, height: h } = base.info, head = arg(c, "text").trim(), sub = arg(c, "subtext").trim();
    if (!head && !sub) throw new Problem(422, "This node received no text.");
    const color = arg(c, "color") === "black" ? "#0a0a0a" : "#ffffff", px = (Math.min(w, h) * num(c, "size", 8)) / 100, pad = Math.round(Math.min(w, h) * 0.07), gap = Math.round(px * 0.35);
    const parts = await Promise.all([head && drawn(head.slice(0, 200), color, w - pad * 2, px), sub && drawn(sub.slice(0, 300), color, w - pad * 2, px * 0.45)].filter((x) => !!x));
    const total = parts.reduce((s, q) => s + q.info.height, 0) + gap * (parts.length - 1), where = arg(c, "position");
    let top = where === "top" ? pad : where === "center" ? Math.round((h - total) / 2) : h - pad - total;
    const layers: OverlayOptions[] = [], dark = color === "#ffffff" ? "0,0,0" : "255,255,255";
    if (c.node.params.shade !== false) {
      const [y1, y2] = where === "top" ? [1, 0] : [0, 1], stops = where === "center" ? `<stop offset="0" stop-color="rgb(${dark})" stop-opacity="0"/><stop offset=".5" stop-color="rgb(${dark})" stop-opacity=".6"/><stop offset="1" stop-color="rgb(${dark})" stop-opacity="0"/>` : `<stop offset=".35" stop-color="rgb(${dark})" stop-opacity="0"/><stop offset="1" stop-color="rgb(${dark})" stop-opacity=".72"/>`;
      layers.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" x2="0" y1="${y1}" y2="${y2}">${stops}</linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`) });
    }
    for (const q of parts) { const room = Math.max(0, h - q.info.height); layers.push({ input: q.data, left: pad, top: Math.max(0, Math.min(room, top)) }); top += q.info.height + gap; }
    return { outputs: { image: [await save(c, await sharp(base.data).composite(layers).webp({ quality: 92 }).toBuffer(), "image/webp", { prompt: head })] } };
  },
  "video.frames": async (c) => {
    const v = c.inputs.video?.[0];
    if (!v) throw new Problem(422, "This node received no video.");
    const { bytes, row } = await bytesOf(v, c.who.id), frames = await extractFrames(bytes, row.mime, num(c, "count", 3), arg(c, "at").trim());
    return { outputs: { images: await Promise.all(frames.map((f) => save(c, f, "image/jpeg"))) } };
  },
};
