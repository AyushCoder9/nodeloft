/**
 * Scores the agent on requests with checkable answers. Uses the real model and the real agent code.
 *   npm run eval:agent                 all cases, prints a table and updates src/site/facts.json
 *   npm run eval:agent -- --only=3     the first three
 */
import { readFileSync, writeFileSync } from "node:fs";
import { runAgent } from "@/agent/agent";
import { modelById } from "@/ai/models";
import type { Graph } from "@/engine/types";
import { EMPTY_GRAPH } from "@/engine/types";
import { getDb, schema } from "@/server/db";
import { TEMPLATES } from "@/templates";
import type { AgentEvent } from "@/agent/types";

interface Case { ask: string; from?: string; needs: string[]; not?: string[]; check?: (g: Graph, start: Graph) => boolean }
const has = (g: Graph, t: string) => g.nodes.some((n) => n.type === t), prompts = (g: Graph) => JSON.stringify(g.nodes.map((n) => n.params)).toLowerCase();
const CASES: Case[] = [
  { ask: "Turn a product photo into three ad posters", needs: ["input.image", "image.text", "output"] },
  { ask: "Summarise a web page in five bullet points", needs: ["input.web", "ai.text", "output"], not: ["ai.image"] },
  { ask: "Write a haiku about my topic and make a picture for it", needs: ["ai.text", "ai.image", "output"] },
  { ask: "Transcribe a meeting recording and list the action items", needs: ["input.audio", "ai.transcribe", "ai.text", "output"] },
  { ask: "Read an article and turn it into a short podcast", needs: ["ai.text", "ai.speech", "output"], check: (g) => has(g, "input.web") || has(g, "input.text") },
  { ask: "Translate my text into Spanish, Hindi and Japanese", needs: ["output"], check: (g) => (has(g, "ai.text") || has(g, "ai.list")) && /spanish/.test(prompts(g)) && /hindi/.test(prompts(g)) && /japanese/.test(prompts(g)) },
  { ask: "Take four frames from a video and describe what happens", needs: ["input.video", "video.frames", "output"], check: (g) => has(g, "ai.text") || has(g, "ai.list") },
  { ask: "Crop a photo to a square and sharpen it to twice the size", needs: ["input.image", "image.upscale", "output"], check: (g) => has(g, "image.crop") || has(g, "image.resize") },
  { ask: "Generate five logo ideas for a bakery, one image per idea", needs: ["ai.list", "ai.image", "output"], check: (g) => g.nodes.some((n) => n.type === "ai.list" && n.params.count === 5) },
  { ask: "Make an image, then ask me before enlarging it", needs: ["ai.image", "logic.approval", "image.upscale", "output"] },
  { ask: "Research which of two web pages explains photosynthesis better", needs: ["output"], check: (g) => has(g, "ai.agent") || g.nodes.filter((n) => n.type === "input.web").length >= 2 },
  { ask: "If my text mentions a refund, write an apology, otherwise write a thank you", needs: ["ai.text", "output"], check: (g) => (g.edges.some((e) => e.fromPort === "yes") && g.edges.some((e) => e.fromPort === "no")) || (/refund/.test(prompts(g)) && /apolog/.test(prompts(g)) && /thank/.test(prompts(g))) },
  { ask: "Write a product description and check it against my brand rules", needs: ["ai.text", "output"] },
  { ask: "Remove the background clutter from my photo and add the headline Summer Sale", needs: ["input.image", "ai.edit", "image.text", "output"], check: (g) => /summer sale/.test(prompts(g)) },
  { ask: "Turn each line of my text into its own image", needs: ["logic.split", "ai.image", "output"] },
  { ask: "Make a five second video of a paper boat", needs: ["ai.video", "output"], check: (g) => g.nodes.some((n) => n.type === "ai.video" && n.params.seconds === 5) },
  { ask: "Describe a photo for someone who cannot see it, then read it aloud", needs: ["input.image", "ai.text", "ai.speech", "output"] },
  { ask: "Compare my CV with a job post and write a cover letter", needs: ["input.text", "ai.text", "output"], check: (g) => g.nodes.filter((n) => n.type === "input.text").length >= 2 },
  { ask: "Create a wide 16:9 cover image for my blog title", needs: ["ai.image", "output"], check: (g) => g.nodes.some((n) => n.type === "ai.image" && n.params.ratio === "16:9") },
  { ask: "Get three different explanations of my topic and pick the best", needs: ["ai.text", "output"], check: (g) => g.nodes.filter((n) => n.type.startsWith("ai.")).length >= 2 },
  // Changes to something that already exists. Untouched parts must stay.
  { from: "ad-posters", ask: "Make the posters square", needs: ["ai.edit"], check: (g) => g.nodes.some((n) => n.params.ratio === "1:1") || g.nodes.some((n) => n.type === "image.resize") },
  { from: "ad-posters", ask: "Make five posters instead of three", needs: ["ai.list"], check: (g) => g.nodes.some((n) => n.type === "ai.list" && n.params.count === 5) },
  { from: "ad-posters", ask: "Put the headline at the top in black", needs: ["image.text"], check: (g) => g.nodes.some((n) => n.type === "image.text" && n.params.position === "top" && n.params.color === "black") },
  { from: "captions", ask: "Add Portuguese to the languages", needs: ["logic.split"], check: (g) => /portuguese/.test(prompts(g)) && /hindi/.test(prompts(g)) },
  { from: "article-audio", ask: "Also save the script translated into French", needs: ["ai.speech"], check: (g, s) => /french/.test(prompts(g)) && g.nodes.length > s.nodes.length },
  { from: "meeting-notes", ask: "Read the notes aloud at the end", needs: ["ai.speech"], check: (g) => g.edges.some((e) => g.nodes.find((n) => n.id === e.to)?.type === "ai.speech") },
  { from: "storyboard", ask: "Use eight shots and a watercolour style", needs: ["ai.image"], check: (g) => /watercolou?r/.test(prompts(g)) && g.nodes.some((n) => n.type === "ai.list" && n.params.count === 8) },
  { from: "brand-kit", ask: "Remove the mood image", needs: ["ai.list"], not: ["ai.image"] },
  { from: "prompt-compare", ask: "Add a fourth answer written as a poem", needs: ["ai.text"], check: (g, s) => g.nodes.length === s.nodes.length + 1 && /poem/.test(prompts(g)) && g.edges.filter((e) => e.to === "judge").length === 4 },
  { from: "restyle-approve", ask: "Skip the approval step", needs: ["ai.edit", "image.upscale"], not: ["logic.approval"], check: (g) => g.edges.some((e) => g.nodes.find((n) => n.id === e.to)?.type === "image.upscale") },
];
const only = Number(process.argv.find((a) => a.startsWith("--only="))?.slice(7)) || CASES.length, model = process.argv.find((a) => a.startsWith("--model="))?.slice(8), who = { id: "eval", guest: false };
const db = await getDb();
await db.insert(schema.user).values({ id: "eval", name: "Eval", email: "eval@nodeloft.invalid" }).onConflictDoNothing();
let overloaded = 0, first = 0, final = 0, right = 0, firstEdit = 0, used = "";
const pick = process.argv.find((a) => a.startsWith("--cases="))?.slice(8).split(",").map(Number), failures: string[] = [], list = pick ? pick.map((n) => CASES[n - 1]!) : CASES.slice(0, only);
for (const [i, c] of list.entries()) {
  await db.delete(schema.usage);
  const start = c.from ? TEMPLATES.find((t) => t.id === c.from)!.graph : EMPTY_GRAPH, t0 = Date.now(), events: AgentEvent[] = [];
  let seen = 0;
  try {
    const s = await runAgent({ who, message: c.ask, mode: "plan", graph: start, results: {}, selection: [], history: [], model, assets: async () => [] }, (e) => { if (e.type === "commands" && !seen) seen = Date.now() - t0; if (e.type === "step" && e.problems?.length) console.log("     fixed:", e.problems.join(" | ")); if (e.type === "done") used = e.model ?? used; events.push(e); });
    const errors = s.issues().filter((x) => x.level === "error" && x.code !== "needs_file"), kinds = c.needs.every((t) => has(s.graph, t)) && !(c.not ?? []).some((t) => has(s.graph, t)) && (c.check?.(s.graph, start) ?? true), clean = !events.some((e) => e.type === "step" && /Correcting|repairing/.test(e.label));
    if (!errors.length && s.commands.length) final++;
    if (!errors.length && clean && s.commands.length) first++;
    if (pick) console.log(JSON.stringify(s.commands.filter((x) => x.do !== "move")).slice(0, 700), "SAID:", events.map((e) => (e.type === "text" ? e.text : "")).join("").slice(0, 300));
    if (kinds) right++; else failures.push(`${c.ask}: made ${s.graph.nodes.map((n) => n.type).join(", ")}`);
    if (errors.length) failures.push(`${c.ask}: ${errors.map((e) => e.message).join(" ")}`);
    firstEdit += seen || Date.now() - t0;
    console.log(`${errors.length || !kinds ? "MISS" : "ok  "} ${String(i + 1).padStart(2)} ${c.ask} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  } catch (e) { if (/overloaded|busy|did not answer/.test(String(e))) overloaded++; failures.push(`${c.ask}: ${e instanceof Error ? e.message : e}`); console.log(`FAIL ${i + 1} ${c.ask}: ${e instanceof Error ? e.message : e}`); }
  await new Promise((r) => setTimeout(r, Number(process.env.EVAL_PAUSE_MS ?? 4000)));
}
const pct = (n: number) => Math.round((n / list.length) * 100), out = { cases: list.length, first: pct(first), final: pct(final), right: pct(right), overloaded, firstEditSeconds: Number((firstEdit / list.length / 1000).toFixed(1)), model: modelById(used)?.label ?? used, date: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) };
console.log(out, failures.length ? `\n${failures.join("\n")}` : "");
if (!pick && list.length === CASES.length) { const p = "src/site/facts.json"; writeFileSync(p, `${JSON.stringify({ ...JSON.parse(readFileSync(p, "utf8")), agent: out }, null, 2)}\n`); }
process.exit(0);
