import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { experimental_generateVideo as generateVideo, generateImage, generateSpeech, streamText, type LanguageModel, type ModelMessage } from "ai";
import sharp from "sharp";
import { AUTO, CF_MODEL, KEY_LABEL, modelById, SPEECH_MODEL } from "@/ai/models";
import { env } from "./env";
import { Problem } from "./problem";
import { ownKey, type Provider } from "./keys";
import { NEURONS, spend, type Metric, type Payer } from "./limits";
import * as fake from "./ai-test";

export interface Usage { tokens?: number; model: string }

function provider(name: Provider, apiKey: string): (id: string) => LanguageModel {
  return name === "google" ? createGoogle({ apiKey }) : name === "anthropic" ? createAnthropic({ apiKey }) : createOpenAI({ apiKey });
}

/** Picks the key to use: the person's own first, then the free site key with daily limits. */
async function keyFor(who: Payer, modelId: string, metric: Metric): Promise<{ name: Provider; key: string; own: boolean }> {
  const m = modelById(modelId);
  if (!m || m.provider === "cloudflare") throw new Problem(422, `The model "${modelId}" is not available.`, "Choose another model in the node's settings.");
  const mine = await ownKey(who.id, m.provider);
  if (mine) return { name: m.provider, key: mine, own: true };
  if (m.access === "key") throw new Problem(402, `${m.label} needs your own ${KEY_LABEL[m.provider]} key.`, "Add it in Settings, or choose a free model.", { needsKey: m.provider });
  if (!env.googleAi) throw new Problem(503, "The free AI service is not connected yet.", "Add your own Google AI key in Settings to use it now.", { needsKey: "google" });
  await spend(who, metric, { metric: "text", amount: 1 });
  return { name: "google", key: env.googleAi, own: false };
}

const statusOf = (e: unknown): number | undefined => { const x = e as { statusCode?: number; lastError?: unknown; cause?: unknown }; return x?.statusCode ?? (x?.lastError ? statusOf(x.lastError) : x?.cause ? statusOf(x.cause) : undefined); };

/** Turns a provider error into something a person can act on. */
export function explain(e: unknown, label: string): Problem {
  if (e instanceof Problem) return e;
  const s = statusOf(e), detail = e instanceof Error ? e.message.slice(0, 200) : "";
  console.error("ai", label, s, detail);
  if (s === 401 || s === 403) return new Problem(401, `${label} did not accept the key.`, "Check your key in Settings.");
  if (s === 404) return new Problem(404, `${label} is no longer offered by its provider.`, "Choose another model.");
  if (s === 429) return new Problem(429, `${label} is busy or its free quota is used up.`, "Wait a minute and run again, or add your own key in Settings.");
  if (s === 503) return new Problem(503, `${label} is overloaded right now.`, "Wait a minute and run again. Finished parts are kept.");
  if (s === 400) return new Problem(400, `${label} refused this request${detail ? `: ${detail}` : "."}`, "Shorten or change the prompt.");
  return new Problem(502, `${label} did not answer.`, "Run the node again.");
}
const retryable = (e: unknown) => { const s = statusOf(e); return s === undefined ? !(e instanceof Problem) : s === 429 || s === 404 || s >= 500; };

/** Call `alive` whenever something arrives. A model that goes quiet is replaced, before or after its first words. */
export interface Attempt { model: LanguageModel; id: string; signal: AbortSignal; alive: () => void }
/** Cloudflare wants text in every message, while the SDK leaves it empty after a tool call. */
const plainMessages: typeof fetch = (url, init) => {
  if (typeof init?.body !== "string") return fetch(url, init);
  const body = JSON.parse(init.body) as { messages?: { content?: unknown }[]; reasoning_effort?: string };
  for (const m of body.messages ?? []) m.content ??= "";
  body.reasoning_effort = "low";
  return fetch(url, { ...init, body: JSON.stringify(body) });
};
const resting = new Map<string, number>();

/** A language model ready to use. "auto" moves on when a free model is busy, silent or out of quota. */
export async function withTextModel<T>(who: Payer, modelId: string, metric: "text" | "agent", call: (a: Attempt) => Promise<T>, o: { signal?: AbortSignal; images?: boolean } = {}): Promise<T> {
  const auto = modelId === "auto", mine = await ownKey(who.id, "google"), all = auto ? AUTO[metric].filter((id) => (modelById(id)!.provider === "google" ? mine || env.googleAi : env.cloudflare && (o.images ? id === "gemma-4-26b" : id !== "gemma-4-26b"))) : [modelId], awake = all.filter((id) => (resting.get(id) ?? 0) < Date.now()), list = [...awake, ...all.filter((id) => !awake.includes(id))];
  if (!list.length) throw new Problem(503, "The free AI service is not connected yet.", "Add your own Google AI key in Settings to use it now.", { needsKey: "google" });
  let last: unknown, paid = false;
  for (const [i, id] of list.entries()) {
    const m = modelById(id), stop = new AbortController(), final = i === list.length - 1;
    let model: LanguageModel;
    if (m?.provider === "cloudflare" && m.family === "text") {
      if (!env.cloudflare) throw new Problem(503, `${m.label} is not connected yet.`, "Choose another model.");
      try { await spend(who, paid ? null : metric, { metric: "neurons", amount: NEURONS[metric] }); } catch (e) { if (auto && !final && e instanceof Problem && e.extra?.limit === "site") continue; throw e; }
      model = createOpenAI({ apiKey: env.cloudflare.token, baseURL: `https://api.cloudflare.com/client/v4/accounts/${env.cloudflare.account}/ai/v1`, fetch: plainMessages }).chat(CF_MODEL[id as "gpt-oss-120b" | "gemma-4-26b"]);
    } else if (paid && m?.provider === "google") model = provider("google", mine ?? env.googleAi!)(id);
    else { const k = await keyFor(who, id, metric); model = provider(k.name, k.key)(id); }
    paid = true;
    const quiet = () => stop.abort(Object.assign(new Error(`${id} stayed silent`), { statusCode: 503 }));
    let timer = setTimeout(quiet, !auto ? 75_000 : final ? 35_000 : metric === "agent" && i === 0 ? 5_000 : metric === "agent" ? 15_000 : id === "gemma-4-26b" ? 25_000 : 8_000);
    try { return await call({ model, id, signal: o.signal ? AbortSignal.any([o.signal, stop.signal]) : stop.signal, alive: () => { clearTimeout(timer); timer = setTimeout(quiet, 12_000); } }); }
    catch (e) {
      last = stop.signal.aborted ? stop.signal.reason : e;
      if (o.signal?.aborted) throw e;
      const next = retryable(last) || (auto && statusOf(last) === 400);
      if (auto && next) resting.set(id, Date.now() + (modelById(id)?.provider === "google" ? 5 * 60_000 : 20_000));
      // Changing model half way is fine: a finished answer replaces what was shown, and the agent's canvas keeps its progress.
      if (final || !next) break;
    } finally { clearTimeout(timer); }
  }
  throw explain(last, auto ? "The free AI service" : modelById(modelId)!.label);
}
/** Short thinking: these tasks need little of it, and it is most of the waiting time. */
export const quick = (id: string) => (id.startsWith("gemini") ? { google: { thinkingConfig: { thinkingLevel: "low" as const } } } : undefined);

export interface Ask { model: string; prompt: string; system?: string; images?: Buffer[]; temperature?: number; maxTokens?: number; onDelta?: (t: string) => void | Promise<void>; signal?: AbortSignal }

export async function askText(who: Payer, a: Ask): Promise<{ text: string } & Usage> {
  if (env.testAi) { await spend(who, "text"); return fake.text(a); }
  const images = await Promise.all((a.images ?? []).slice(0, 10).map((b) => sharp(b).rotate().resize(1536, 1536, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()));
  const messages: ModelMessage[] = [{ role: "user", content: [...images.map((image) => ({ type: "file" as const, data: new Uint8Array(image), mediaType: "image/jpeg" })), { type: "text" as const, text: a.prompt }] }];
  return withTextModel(who, a.model, "text", async ({ model, id, signal, alive }) => {
    let failed: unknown, text = "";
    const r = streamText({ model, messages, instructions: a.system || undefined, temperature: a.temperature, maxOutputTokens: a.maxTokens, maxRetries: 0, abortSignal: signal, providerOptions: quick(id), onError: ({ error }) => { failed = error; } });
    for await (const part of r.textStream) { alive(); text += part; await a.onDelta?.(part); }
    if (failed) throw failed;
    if (!text.trim()) throw new Problem(422, "The model returned an empty answer.", "Change the prompt, or allow a longer answer.");
    return { text, tokens: (await r.usage).totalTokens, model: id };
  }, { signal: a.signal, images: images.length > 0 });
}

const SIZE: Record<string, [number, number]> = { "1:1": [1024, 1024], "4:5": [896, 1120], "9:16": [768, 1344], "3:2": [1216, 816], "16:9": [1344, 768] };

async function cloudflare(model: string, body: BodyInit, headers?: HeadersInit): Promise<Record<string, unknown>> {
  const cf = env.cloudflare;
  if (!cf) throw new Problem(503, "Free image generation is not connected yet.", "Add your own Google AI key in Settings and choose a Nano Banana model.");
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cf.account}/ai/run/${model}`, { method: "POST", headers: { authorization: `Bearer ${cf.token}`, ...headers }, body, signal: AbortSignal.timeout(110_000) });
  const data = (await res.json().catch(() => ({}))) as { result?: Record<string, unknown>; errors?: { message: string }[] };
  if (!res.ok || !data.result) {
    const msg = data.errors?.[0]?.message ?? "";
    if (/nsfw|safety|flagged/i.test(msg)) throw new Problem(422, "The image model refused this description.", "Change the prompt.");
    throw Object.assign(new Error(msg || "Cloudflare AI error"), { statusCode: res.status });
  }
  return data.result;
}

export async function makeImage(who: Payer, a: { model: string; prompt: string; ratio: string; images?: Buffer[]; seed?: number }): Promise<{ bytes: Buffer; mime: string } & Usage> {
  const m = modelById(a.model), [width, height] = SIZE[a.ratio] ?? SIZE["1:1"]!;
  if (!m || m.family !== "image") throw new Problem(422, `The image model "${a.model}" is not available.`, "Choose another model.");
  if (a.images?.length && !m.edits) throw new Problem(422, `${m.label} cannot edit images.`, "Choose FLUX.2 klein.");
  if (env.testAi && m.access === "free") { await spend(who, "image"); return fake.image({ prompt: a.prompt, width, height, from: a.images?.[0], seed: a.seed }); }
  try {
    if (m.provider === "cloudflare") {
      await spend(who, "image", { metric: "neurons", amount: NEURONS[a.model as "flux-2-klein"] + (a.images?.length ?? 0) * 6 });
      let out: Record<string, unknown>;
      // Cloudflare refuses a seed for this model. It picks its own, so repeats still differ.
      if (a.model === "flux-1-schnell") out = await cloudflare(CF_MODEL["flux-1-schnell"], JSON.stringify({ prompt: a.prompt.slice(0, 2048), steps: 4 }), { "content-type": "application/json" });
      else {
        const form = new FormData();
        form.append("prompt", a.prompt); form.append("width", String(width)); form.append("height", String(height));
        if (a.seed) form.append("seed", String(a.seed));
        for (const [i, b] of (a.images ?? []).slice(0, 4).entries()) form.append(`input_image_${i}`, new Blob([new Uint8Array(await sharp(b).rotate().resize(511, 511, { fit: "inside", withoutEnlargement: true }).png().toBuffer())], { type: "image/png" }), `image${i}.png`);
        out = await cloudflare(CF_MODEL["flux-2-klein"], form);
      }
      const bytes = Buffer.from(String(out.image ?? ""), "base64");
      if (bytes.length < 500) throw new Error("empty image");
      return { bytes: await sharp(bytes).webp({ quality: 92 }).toBuffer(), mime: "image/webp", model: a.model };
    }
    const k = await keyFor(who, a.model, "image"), google = createGoogle({ apiKey: k.key });
    const r = await generateImage({ model: google.image(a.model), prompt: a.images?.length ? { text: a.prompt, images: a.images.slice(0, 4).map((b) => new Uint8Array(b)) } : a.prompt, aspectRatio: a.ratio as `${number}:${number}`, maxRetries: 1 });
    return { bytes: Buffer.from(r.image.uint8Array), mime: r.image.mediaType, model: a.model };
  } catch (e) { throw explain(e, m.label); }
}

export async function makeVideo(who: Payer, a: { model: string; prompt: string; ratio: string; seconds: number; image?: Buffer }): Promise<{ bytes: Buffer; mime: string } & Usage> {
  const k = await keyFor(who, a.model, "image");
  try {
    const r = await generateVideo({ model: createGoogle({ apiKey: k.key }).video(a.model), prompt: a.image ? { image: new Uint8Array(a.image), text: a.prompt } : a.prompt, aspectRatio: a.ratio as `${number}:${number}`, duration: a.seconds, maxRetries: 0 });
    return { bytes: Buffer.from(r.video.uint8Array), mime: r.video.mediaType || "video/mp4", model: a.model };
  } catch (e) { throw explain(e, modelById(a.model)!.label); }
}

export async function speak(who: Payer, a: { text: string; voice: string; tone?: string }): Promise<{ bytes: Buffer; mime: string } & Usage> {
  if (env.testAi) { await spend(who, "speech"); return fake.speech(a.text); }
  const mine = await ownKey(who.id, "google"), key = mine ?? env.googleAi;
  if (!key) throw new Problem(503, "Speech is not connected yet.", "Add your own Google AI key in Settings.", { needsKey: "google" });
  if (!mine) await spend(who, "speech", { metric: "speech", amount: 1 });
  try {
    const r = await generateSpeech({ model: createGoogle({ apiKey: key }).speech(SPEECH_MODEL), text: a.text.slice(0, 5000), voice: a.voice, instructions: a.tone || undefined, outputFormat: "wav", maxRetries: 1 });
    return { bytes: Buffer.from(r.audio.uint8Array), mime: r.audio.mediaType.split(";")[0]!, model: SPEECH_MODEL };
  } catch (e) { throw explain(e, "Gemini speech"); }
}

export async function transcribe(who: Payer, audio: Buffer): Promise<{ text: string } & Usage> {
  if (env.testAi) { await spend(who, "transcribe"); return { text: "[Test transcript] Welcome everyone. Today we agreed to ship on Friday.", model: "test" }; }
  await spend(who, "transcribe", { metric: "neurons", amount: Math.max(NEURONS.transcribe, Math.round((audio.length / 480_000) * NEURONS.transcribe)) });
  try {
    const out = await cloudflare(CF_MODEL.whisper, JSON.stringify({ audio: audio.toString("base64") }), { "content-type": "application/json" });
    const text = String(out.text ?? "").trim();
    if (!text) throw new Problem(422, "No speech was found in this recording.");
    return { text, model: "whisper-large-v3-turbo" };
  } catch (e) { throw explain(e, "Whisper"); }
}
