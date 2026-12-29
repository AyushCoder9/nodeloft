/** Every model name lives here, and `npm run models:check` calls each one, because providers retire models often. */
export type Family = "text" | "image" | "video";
export interface Model {
  id: string;
  label: string;
  family: Family;
  provider: "google" | "anthropic" | "openai" | "cloudflare";
  /** free: works for everyone within the daily limits. key: needs your own key for that provider. */
  access: "free" | "key";
  note: string;
  edits?: boolean;
}

export const MODELS: Model[] = [
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", family: "text", provider: "google", access: "free", note: "Fastest free model" },
  { id: "gemini-helium", label: "Gemini Helium", family: "text", provider: "google", access: "free", note: "Stronger, a little slower" },
  { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash", family: "text", provider: "google", access: "free", note: "Often busy" },
  { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", family: "text", provider: "google", access: "free", note: "Strong, can take a while" },
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", family: "text", provider: "google", access: "free", note: "Strong, often busy" },
  { id: "gpt-oss-120b", label: "GPT-OSS 120B", family: "text", provider: "cloudflare", access: "free", note: "Open model, text only" },
  { id: "gemma-4-26b", label: "Gemma 4 26B", family: "text", provider: "cloudflare", access: "free", note: "Open model, understands images" },
  { id: "claude-opus-5-5", label: "Claude Opus 5.5", family: "text", provider: "anthropic", access: "key", note: "Strongest reasoning" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", family: "text", provider: "anthropic", access: "key", note: "Balanced" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", family: "text", provider: "anthropic", access: "key", note: "Fast" },
  { id: "gpt-6-sol", label: "GPT-6 Sol", family: "text", provider: "openai", access: "key", note: "OpenAI" },
  { id: "flux-2-klein", label: "FLUX.2 klein", family: "image", provider: "cloudflare", access: "free", note: "All shapes, can edit", edits: true },
  { id: "flux-1-schnell", label: "FLUX.1 schnell", family: "image", provider: "cloudflare", access: "free", note: "Fastest, square only" },
  { id: "gemini-nano-banana-3", label: "Nano Banana 3", family: "image", provider: "google", access: "key", note: "Best detail and text", edits: true },
  { id: "gemini-3.1-flash-lite-image", label: "Nano Banana Lite", family: "image", provider: "google", access: "key", note: "Low cost", edits: true },
  { id: "gemini-omni-1.2-flash", label: "Gemini Omni 1.2 Flash", family: "video", provider: "google", access: "key", note: "About $0.07 per second at 720p" },
];

/**
 * "auto" tries these in order. A model that stays silent too long is dropped for the next one,
 * because free models are often overloaded. Two companies are in the list, so one can be down. Order comes from measured response times.
 */
export const AUTO = { text: ["gemini-3.5-flash-lite", "gpt-oss-120b", "gemma-4-26b", "gemini-helium", "gemini-3.6-flash", "gemini-4-hydrogen"], agent: ["gemini-helium", "gpt-oss-120b", "gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-4-hydrogen"] };
export const SPEECH_MODEL = "gemini-3.8-flash-lite-tts";
export const CF_MODEL = { "flux-2-klein": "@cf/black-forest-labs/flux-2-klein-4b", "flux-1-schnell": "@cf/black-forest-labs/flux-1-schnell", "gpt-oss-120b": "@cf/openai/gpt-oss-120b", "gemma-4-26b": "@cf/google/gemma-4-26b-a4b-it", whisper: "@cf/openai/whisper-large-v3-turbo" } as const;
export const modelById = (id: string) => MODELS.find((m) => m.id === id);
export const modelLabel = (id: string) => (id === "auto" ? "Automatic" : (modelById(id)?.label ?? id));
export const KEY_LABEL = { google: "Google AI", anthropic: "Anthropic", openai: "OpenAI" } as const;
