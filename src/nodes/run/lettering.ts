import { readFile } from "node:fs/promises";
import path from "node:path";
import * as opentype from "opentype.js";
import { Problem } from "@/server/problem";

/** Draws text as shapes, so it looks the same on every server, even one without any fonts. */
type Font = opentype.Font;
// Bundlers see named exports here, plain Node sees one default object.
const kit = opentype as unknown as { parse?: typeof opentype.parse; default?: { parse: typeof opentype.parse } }, parse = kit.parse ?? kit.default!.parse;
let font: Promise<Font> | undefined;
const load = () => (font ??= readFile(path.join(process.cwd(), "node_modules/geist/dist/fonts/geist-sans/Geist-Bold.ttf")).then((b) => parse(new Uint8Array(b).buffer)));

export async function lettering(text: string, color: string, size: number, maxWidth: number): Promise<{ svg: Buffer; width: number; height: number }> {
  const f = await load(), wide = (s: string) => f.getAdvanceWidth(s, size, { letterSpacing: -0.02 }), missing = [...new Set(text.replace(/\s/g, ""))].filter((c) => f.charToGlyphIndex(c) === 0);
  if (missing.length) throw new Problem(422, `The headline font has no letters for "${missing.slice(0, 4).join("")}".`, "It covers Latin and Cyrillic alphabets. For other scripts, keep the text beside the image.");
  const lines: string[] = [];
  for (const part of text.split("\n")) {
    let line = "";
    for (const word of part.split(/\s+/).filter(Boolean)) {
      if (line && wide(`${line} ${word}`) > maxWidth) { lines.push(line); line = ""; }
      line = line ? `${line} ${word}` : word;
      while (wide(line) > maxWidth && line.length > 1) { let n = line.length - 1; while (n > 1 && wide(line.slice(0, n)) > maxWidth) n--; lines.push(line.slice(0, n)); line = line.slice(n); }
    }
    if (line) lines.push(line);
  }
  const step = size * 1.12, height = Math.ceil(step * lines.length + size * 0.12), width = Math.ceil(Math.min(maxWidth, Math.max(...lines.map(wide))) + 4);
  const paths = lines.map((l, i) => `<path fill="${color}" d="${f.getPath(l, 0, size * 0.92 + i * step, size, { letterSpacing: -0.02 }).toPathData(2)}"/>`).join("");
  return { svg: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${paths}</svg>`), width, height };
}
