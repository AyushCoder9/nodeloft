import type { NodeOutcome, PortValues, Value } from "@/engine/types";
import { isMedia, toText } from "../defs";

/** Nodes that need no server work. Pure functions, so they can run anywhere. */
type Instant = (params: Record<string, unknown>, inputs: PortValues) => PortValues;
const text = (s: string): Value => ({ t: "text", text: s });
const file = (params: Record<string, unknown>): Value => {
  const a = params.asset as (Extract<Value, { asset: string }> & { name?: string }) | null;
  if (!a?.asset) throw new Error("No file chosen.");
  return { t: a.t, asset: a.asset, hash: a.hash, ...(a.w && { w: a.w }), ...(a.h && { h: a.h }), ...(a.sec && { sec: a.sec }) };
};
const first = (v?: Value[]) => (v ?? []).map(toText).join("\n");

/** Runs a person's pattern with short input and no nested repeats, so it cannot hang the server. */
function matches(s: string, pattern: string): boolean {
  if (/[+*}]\)?[+*{]|\([^)]*[+*][^)]*\)[+*{]/.test(pattern)) throw new Error("This pattern is too complex. Avoid repeats inside repeats.");
  try { return new RegExp(pattern, "i").test(s.slice(0, 5000)); } catch { throw new Error("This pattern is not valid."); }
}

export const INSTANT: Record<string, Instant> = {
  "input.text": (q) => ({ text: [text(String(q.text ?? ""))] }),
  "input.image": (q) => ({ image: [file(q)] }),
  "input.video": (q) => ({ video: [file(q)] }),
  "input.audio": (q) => ({ audio: [file(q)] }),
  "logic.template": (q, i) => ({ text: [text(String(q.template ?? "").replace(/\{([abc])\}/g, (_, k: string) => first(i[k])))] }),
  "logic.split": (q, i) => {
    const by = q.by === "paragraph" ? /\n\s*\n/ : q.by === "comma" ? /,/ : /\n/;
    const items = first(i.text).split(by).map((s) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter(Boolean).slice(0, Number(q.limit ?? 6));
    if (!items.length) throw new Error("There was nothing to split.");
    return { items: items.map(text) };
  },
  "logic.router": (q, i) => {
    const s = first(i.text), v = String(q.value ?? "");
    const yes = q.test === "equals" ? s.trim().toLowerCase() === v.trim().toLowerCase() : q.test === "longer" ? s.length > (Number(v) || 0) : q.test === "matches" ? matches(s, v) : s.toLowerCase().includes(v.toLowerCase());
    return yes ? { yes: [text(s)], no: [] } : { yes: [], no: [text(s)] };
  },
  output: (_, i) => Object.fromEntries(["text", "image", "video", "audio"].map((k) => [k, i[k] ?? []])),
};

export function runInstant(type: string, params: Record<string, unknown>, inputs: PortValues): NodeOutcome {
  try { return { status: "done", outputs: INSTANT[type]!(params, inputs), ms: 0 }; } catch (e) { return { status: "failed", outputs: {}, error: e instanceof Error ? e.message : "This node failed.", ms: 0 }; }
}
export { isMedia };
