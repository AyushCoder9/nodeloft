import sharp from "sharp";
import { hashOf } from "./problem";

/** Predictable stand-ins used only when AI_MODE=test. Everything is labelled, so it can never pass for real output. */
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function text(a: { prompt: string; images?: Buffer[]; onDelta?: (t: string) => void | Promise<void> }) {
  if (a.prompt.includes("FAIL")) throw Object.assign(new Error("Test failure"), { statusCode: 400 });
  const items = /exactly (\d+) items/.exec(a.prompt)?.[1];
  const topic = a.prompt.replace(/\s+/g, " ").slice(0, 90);
  const answer = items ? JSON.stringify({ items: Array.from({ length: Number(items) }, (_, i) => `[Test ${i + 1}] ${topic.slice(0, 40)}`) }) : `[Test answer${a.images?.length ? `, ${a.images.length} images` : ""}] ${topic}`;
  for (const w of answer.match(/\S+\s*/g) ?? []) { await wait(12); await a.onDelta?.(w); }
  return { text: answer, tokens: Math.ceil((a.prompt.length + answer.length) / 4), model: "test" };
}

const xml = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
export async function image(a: { prompt: string; width: number; height: number; from?: Buffer; seed?: number }) {
  if (a.prompt.includes("FAIL")) throw Object.assign(new Error("Test failure"), { statusCode: 400 });
  await wait(250);
  const h = parseInt(hashOf(a.prompt + (a.seed ?? "")).slice(0, 6), 16) % 360, { width: w, height: t } = a;
  const label = `<text x="${w / 2}" y="${t / 2}" font-family="Helvetica,Arial" font-size="${w / 14}" fill="#fff" text-anchor="middle">TEST IMAGE</text><text x="${w / 2}" y="${t / 2 + w / 14}" font-family="Helvetica,Arial" font-size="${w / 34}" fill="#ffffffbb" text-anchor="middle">${xml(a.prompt.slice(0, 46))}</text>`;
  const bg = `<defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="hsl(${h},60%,42%)"/><stop offset="1" stop-color="hsl(${(h + 70) % 360},62%,28%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)" opacity="${a.from ? 0.55 : 1}"/>`;
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${t}">${bg}${label}</svg>`);
  const bytes = a.from ? await sharp(a.from).resize(w, t, { fit: "cover" }).composite([{ input: svg }]).webp().toBuffer() : await sharp(svg).webp().toBuffer();
  return { bytes, mime: "image/webp", model: "test" };
}

export function speech(t: string) {
  const rate = 16000, n = rate * Math.min(4, 1 + Math.floor(t.length / 80)), pcm = Buffer.alloc(44 + n * 2);
  pcm.write("RIFF", 0); pcm.writeUInt32LE(36 + n * 2, 4); pcm.write("WAVEfmt ", 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(rate, 24); pcm.writeUInt32LE(rate * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write("data", 36); pcm.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) pcm.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 220) * 5000), 44 + i * 2);
  return { bytes: pcm, mime: "audio/wav", model: "test" };
}
