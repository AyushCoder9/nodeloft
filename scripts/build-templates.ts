/**
 * Makes the sample files and runs every template once, saving the results with the site.
 *   AI_MODE=test npm run templates:build     placeholders for local work
 *   npm run templates:build                  real models (needs GOOGLE_AI_API_KEY and Cloudflare keys)
 * Pass template ids to rebuild only those: npm run templates:build -- ad-posters
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { buildPlan } from "@/engine/graph";
import { mergeOutputs, perItem, runStatus, schedule } from "@/engine/schedule";
import type { NodeOutcome, Value } from "@/engine/types";
import { isMedia } from "@/nodes/defs";
import { RUNNERS } from "@/nodes/run";
import { INSTANT, runInstant } from "@/nodes/run/instant";
import { makeImage, speak } from "@/server/ai";
import { bytesOf } from "@/server/assets";
import { getDb, schema } from "@/server/db";
import { keyOf } from "@/server/engine/cache";
import { env } from "@/server/env";
import { TEMPLATES } from "@/templates";

const who = { id: "template-builder", guest: false }, dir = path.resolve("public/templates/files"), out = path.resolve("src/templates/results.json"), live = !env.testAi;
const only = process.argv.slice(2).filter((a) => !a.startsWith("-")), ffmpeg = path.resolve("node_modules/ffmpeg-static/ffmpeg");
mkdirSync(dir, { recursive: true });
const db = await getDb();
await db.insert(schema.user).values({ ...who, name: "Templates", email: "templates@nodeloft.invalid" } as never).onConflictDoNothing();
await db.delete(schema.usage);

const mug = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><defs><linearGradient id="b" x2="0" y2="1"><stop stop-color="#efe7dc"/><stop offset="1" stop-color="#d9cbb8"/></linearGradient><linearGradient id="m" x2="1"><stop stop-color="#5b7f86"/><stop offset=".5" stop-color="#7ba3a8"/><stop offset="1" stop-color="#456369"/></linearGradient></defs><rect width="1024" height="1024" fill="url(#b)"/><rect y="720" width="1024" height="304" fill="#c4b19a"/><ellipse cx="500" cy="770" rx="270" ry="40" fill="#00000026"/><path d="M700 420c130-10 150 220-30 230" fill="none" stroke="#557a81" stroke-width="44"/><path d="M290 350h420v330c0 60-50 90-110 90H400c-60 0-110-30-110-90z" fill="url(#m)"/><ellipse cx="500" cy="350" rx="210" ry="46" fill="#8db1b5"/><ellipse cx="500" cy="354" rx="180" ry="34" fill="#4a2f20"/><path d="M290 560c140 40 280 40 420 0v40c-140 40-280 40-420 0z" fill="#e9dfd0" opacity=".85"/></svg>`;
const desk = `<svg xmlns="http://www.w3.org/2000/svg" width="1216" height="816"><defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="#f6c89a"/><stop offset="1" stop-color="#f3e3cf"/></linearGradient></defs><rect width="1216" height="816" fill="#3c4a52"/><rect x="380" y="70" width="620" height="430" fill="url(#s)"/><circle cx="820" cy="250" r="60" fill="#fff3dd"/><path d="M380 430q150-120 300-20t320-60v150H380z" fill="#7f9a84"/><path d="M690 70v430M380 285h620" stroke="#e8ddcf" stroke-width="12"/><rect y="560" width="1216" height="256" fill="#8a5f3d"/><rect x="430" y="400" width="330" height="200" rx="10" fill="#20262b"/><rect x="446" y="416" width="298" height="166" fill="#a9c3cc"/><path d="M395 606h400l30 24H365z" fill="#c9cfd2"/><rect x="900" y="500" width="90" height="100" rx="12" fill="#c86f4a"/><path d="M945 500c-60-90-20-150-10-170 20 40 60 90 10 170zM945 500c30-70 90-80 110-80-20 50-60 80-110 80z" fill="#4f7a57"/><rect x="180" y="560" width="150" height="34" rx="4" fill="#d9b26a"/><rect x="196" y="530" width="140" height="32" rx="4" fill="#3f6e7a"/></svg>`;
if (!only.length || !existsSync(path.join(dir, "mug.webp")) || process.argv.includes("--samples")) {
  const shot = async (name: string, svg: string, prompt: string, ratio: string) => writeFileSync(path.join(dir, `${name}.webp`), await sharp(live ? (await makeImage(who, { model: "flux-2-klein", prompt, ratio, seed: 7 })).bytes : Buffer.from(svg)).webp({ quality: 86 }).toBuffer());
  await shot("mug", mug, "Studio product photograph of one handmade ceramic mug, blue-grey glaze with an unglazed sand-coloured band, plain warm beige background, soft shadow, centred, no text", "1:1");
  await shot("desk", desk, "Photograph of a tidy wooden desk by a large window at golden hour, open laptop, terracotta plant pot, two books, soft light, no people, no text", "3:2");
  execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-loop", "1", "-t", "4", "-i", path.join(dir, "desk.webp"), "-loop", "1", "-t", "4", "-i", path.join(dir, "mug.webp"), "-filter_complex", "[0]scale=1920:-2,crop=1280:720,zoompan=z='1+0.0012*on':d=100:s=1280x720:fps=25,setsar=1[a];[1]scale=1920:-2,crop=1280:720,zoompan=z='1.12-0.0012*on':d=100:s=1280x720:fps=25,setsar=1[b];[a][b]concat=n=2:v=1[v]", "-map", "[v]", "-t", "8", "-c:v", "libx264", "-crf", "27", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path.join(dir, "clip.mp4")]);
  writeFileSync(path.join(dir, "talk.wav"), (await speak(who, { voice: "Puck", tone: "Relaxed team meeting", text: "Okay, quick recap. We agreed to launch the new checkout on Friday the sixteenth. Priya will finish the payment tests by Wednesday. Tom writes the help page by Thursday. We still don't know who answers support questions over the weekend, so let's settle that tomorrow. That's everything, thank you all." })).bytes);
}

type Saved = { kind: string; results: Record<string, Record<string, NodeOutcome>> };
const kind = live ? "live" : "test", before = existsSync(out) ? (JSON.parse(readFileSync(out, "utf8")) as Saved) : null, saved: Saved = before && only.length && before.kind === kind ? before : { kind, results: {} };
let bad = 0;
for (const t of TEMPLATES.filter((x) => !only.length || only.includes(x.id))) {
  for (const f of readdirSync(dir)) if (f.startsWith(`${t.id}-`)) rmSync(path.join(dir, f));
  const results = await schedule(buildPlan(t.graph), async (node, inputs): Promise<NodeOutcome> => {
    if (node.type === "logic.approval") return { status: "done", outputs: inputs };
    if (INSTANT[node.type]) return runInstant(node.type, node.params, inputs);
    const from = Date.now();
    try {
      const parts = [];
      for (const [item, set] of perItem(node, inputs).entries()) parts.push(await RUNNERS[node.type]!({ who, node, inputs: set, item, onDelta: () => {} }));
      const outputs = mergeOutputs(parts.map((q) => q.outputs));
      for (const [port, values] of Object.entries(outputs)) outputs[port] = await Promise.all(values.map(async (v, i): Promise<Value> => {
        if (!isMedia(v)) return v;
        const { bytes } = await bytesOf(v, who.id), ext = v.t === "image" ? "webp" : v.t === "audio" ? "wav" : "mp4", id = `${t.id}-${node.id}-${i}.${ext}`;
        writeFileSync(path.join(dir, id), v.t === "image" ? await sharp(bytes).resize(1400, 1400, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer() : bytes);
        return { ...v, asset: `tpl_${id}` };
      }));
      return { status: "done", outputs, ms: Date.now() - from, startedAt: from, model: parts[0]?.model, tokens: parts.reduce((s, q) => s + (q.tokens ?? 0), 0) || undefined, key: keyOf(node, inputs) };
    } catch (e) { return { status: "failed", outputs: {}, error: e instanceof Error ? e.message : String(e) }; }
  }, { atOnce: 2 });
  const status = runStatus(results);
  if (status !== "done") bad++;
  console.log(status === "done" ? "ok  " : "FAIL", t.id, Object.entries(results).filter(([, r]) => r.status === "failed").map(([k, r]) => `${k}: ${r.error}`).join(" | "));
  if (status === "done" || !saved.results[t.id]) saved.results[t.id] = status === "done" ? results : {};
  writeFileSync(out, `${JSON.stringify(saved, null, 1)}\n`);
}
process.exit(bad ? 1 : 0);
