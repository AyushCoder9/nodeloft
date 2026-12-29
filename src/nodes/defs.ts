import type { Graph, GraphNode, NodeDef, PortDef, PortType, Value } from "@/engine/types";

const p = (id: string, label: string, type: PortType, extra: Partial<PortDef> = {}): PortDef => ({ id, label, type, ...extra });

const RATIOS = [
  { value: "1:1", label: "Square 1:1" },
  { value: "4:5", label: "Portrait 4:5" },
  { value: "9:16", label: "Story 9:16" },
  { value: "3:2", label: "Landscape 3:2" },
  { value: "16:9", label: "Wide 16:9" },
];

/**
 * Every node, in one place. Ports, the settings form, validation, search, the
 * agent's knowledge, the docs and the MCP schema are all derived from this list.
 * Server code for a node lives in `src/nodes/run`; a test checks that each has one.
 */
export const NODE_DEFS: NodeDef[] = [
  // Inputs
  { type: "input.text", version: 1, title: "Text", description: "Type or paste text to use in the workflow.", category: "input", icon: "Type", cost: "instant", keywords: "prompt string write",
    inputs: [], outputs: [p("text", "Text", "text")],
    params: [{ id: "text", label: "Text", kind: "textarea", default: "", placeholder: "Write something", max: 20000 }] },
  { type: "input.image", version: 1, title: "Image", description: "Upload an image or pick one from your assets.", category: "input", icon: "Image", cost: "instant", keywords: "upload photo picture",
    inputs: [], outputs: [p("image", "Image", "image")],
    params: [{ id: "asset", label: "Image", kind: "asset", media: "image", default: null }] },
  { type: "input.video", version: 1, title: "Video", description: "Upload a video or pick one from your assets.", category: "input", icon: "Video", cost: "instant", keywords: "upload clip movie",
    inputs: [], outputs: [p("video", "Video", "video")],
    params: [{ id: "asset", label: "Video", kind: "asset", media: "video", default: null }] },
  { type: "input.audio", version: 1, title: "Audio", description: "Upload a recording or pick one from your assets.", category: "input", icon: "AudioLines", cost: "instant", keywords: "upload sound voice recording podcast",
    inputs: [], outputs: [p("audio", "Audio", "audio")],
    params: [{ id: "asset", label: "Audio", kind: "asset", media: "audio", default: null }] },
  { type: "input.web", version: 1, title: "Web page", description: "Read the text of a public web page.", category: "input", icon: "Globe", cost: "free", keywords: "url link scrape website article",
    inputs: [p("url", "Address", "text")], outputs: [p("text", "Page text", "text")],
    params: [{ id: "url", label: "Address", kind: "text", default: "", placeholder: "https://example.com/article", max: 2000 }] },

  // AI
  { type: "ai.text", version: 1, title: "Ask AI", description: "Write, summarise, translate or describe images with a language model.", category: "ai", icon: "Sparkles", cost: "quota", keywords: "llm prompt gemini claude gpt vision caption translate summarize",
    inputs: [p("prompt", "Prompt", "text"), p("context", "Context", "text", { multiple: true }), p("images", "Images", "image", { multiple: true }), p("system", "Role", "text")],
    outputs: [p("text", "Answer", "text")],
    params: [
      { id: "prompt", label: "Prompt", kind: "textarea", default: "", placeholder: "What should the AI do?", max: 20000 },
      { id: "system", label: "Role", kind: "textarea", default: "", placeholder: "Optional: how it should behave", max: 8000 },
      { id: "model", label: "Model", kind: "model", family: "text", default: "auto" },
      { id: "temperature", label: "Creativity", kind: "slider", default: 0.7, min: 0, max: 1, step: 0.1 },
      { id: "maxTokens", label: "Longest answer", kind: "number", default: 2048, min: 64, max: 8192, step: 64, unit: "tokens" },
    ] },
  { type: "ai.list", version: 1, title: "Make a list", description: "Ask AI for several items. Everything after this node runs once per item.", category: "ai", icon: "ListTree", cost: "quota", keywords: "split ideas scenes variations structured json",
    inputs: [p("prompt", "Prompt", "text"), p("context", "Context", "text", { multiple: true }), p("images", "Images", "image", { multiple: true })],
    outputs: [p("items", "Items", "text")],
    params: [
      { id: "prompt", label: "Prompt", kind: "textarea", default: "", placeholder: "Three headline ideas for this product", max: 20000 },
      { id: "count", label: "How many", kind: "slider", default: 3, min: 1, max: 8, step: 1 },
      { id: "model", label: "Model", kind: "model", family: "text", default: "auto" },
    ] },
  { type: "ai.image", version: 1, title: "Generate image", description: "Create an image from a description.", category: "ai", icon: "ImagePlus", cost: "quota", keywords: "picture flux nano banana art poster",
    inputs: [p("prompt", "Prompt", "text"), p("style", "Style", "text")], outputs: [p("image", "Image", "image")],
    params: [
      { id: "prompt", label: "Prompt", kind: "textarea", default: "", placeholder: "A ceramic mug on a sunlit desk", max: 4000 },
      { id: "style", label: "Style", kind: "text", default: "", placeholder: "Optional: soft studio light, film grain", max: 1000 },
      { id: "ratio", label: "Shape", kind: "select", default: "1:1", options: RATIOS },
      { id: "model", label: "Model", kind: "model", family: "image", default: "flux-2-klein" },
    ] },
  { type: "ai.edit", version: 1, title: "Edit image", description: "Change one to four images with a written instruction.", category: "ai", icon: "Wand2", cost: "quota", keywords: "restyle modify combine background inpaint",
    inputs: [p("images", "Images", "image", { required: true, multiple: true }), p("prompt", "Instruction", "text")], outputs: [p("image", "Image", "image")],
    params: [
      { id: "prompt", label: "Instruction", kind: "textarea", default: "", placeholder: "Put it on a marble table at sunset", max: 4000 },
      { id: "ratio", label: "Shape", kind: "select", default: "1:1", options: RATIOS },
      { id: "model", label: "Model", kind: "model", family: "image", default: "flux-2-klein" },
    ] },
  { type: "ai.video", version: 1, title: "Generate video", description: "Create a short clip. Needs your own Google key.", category: "ai", icon: "Clapperboard", cost: "key", keywords: "movie animate clip omni",
    inputs: [p("prompt", "Prompt", "text"), p("image", "First frame", "image")], outputs: [p("video", "Video", "video")],
    params: [
      { id: "prompt", label: "Prompt", kind: "textarea", default: "", placeholder: "Slow push in on the mug, steam rising", max: 4000 },
      { id: "ratio", label: "Shape", kind: "select", default: "16:9", options: [RATIOS[4]!, RATIOS[2]!] },
      { id: "seconds", label: "Length", kind: "slider", default: 5, min: 3, max: 8, step: 1, unit: "s" },
      { id: "model", label: "Model", kind: "model", family: "video", default: "gemini-omni-1.2-flash" },
    ] },
  { type: "ai.speech", version: 1, title: "Speak", description: "Turn text into natural speech.", category: "ai", icon: "Volume2", cost: "quota", keywords: "tts voice audio narrate podcast",
    inputs: [p("text", "Text", "text", { required: true })], outputs: [p("audio", "Audio", "audio")],
    params: [
      { id: "voice", label: "Voice", kind: "select", default: "Kore", options: ["Kore", "Puck", "Charon", "Aoede", "Fenrir", "Leda"].map((v) => ({ value: v, label: v })) },
      { id: "tone", label: "Tone", kind: "text", default: "", placeholder: "Optional: warm and calm", max: 300 },
    ] },
  { type: "ai.transcribe", version: 1, title: "Transcribe", description: "Turn speech in a recording into text.", category: "ai", icon: "Captions", cost: "quota", keywords: "speech to text whisper meeting notes",
    inputs: [p("audio", "Audio", "audio", { required: true })], outputs: [p("text", "Transcript", "text")], params: [] },
  { type: "ai.agent", version: 1, title: "Agent", description: "Works step by step towards a goal and can read web pages on the way.", category: "ai", icon: "Bot", cost: "quota", keywords: "research browse tools autonomous loop",
    inputs: [p("goal", "Goal", "text"), p("context", "Context", "text", { multiple: true })], outputs: [p("text", "Result", "text")],
    params: [
      { id: "goal", label: "Goal", kind: "textarea", default: "", placeholder: "Compare these three pages and list the differences", max: 8000 },
      { id: "web", label: "Can read web pages", kind: "toggle", default: true },
      { id: "maxSteps", label: "Most steps", kind: "slider", default: 6, min: 2, max: 12, step: 1 },
      { id: "model", label: "Model", kind: "model", family: "text", default: "auto" },
    ] },

  // Media
  { type: "image.crop", version: 1, title: "Crop", description: "Keep part of an image.", category: "media", icon: "Crop", cost: "free", keywords: "cut trim",
    inputs: [p("image", "Image", "image", { required: true })], outputs: [p("image", "Image", "image")],
    params: [
      { id: "x", label: "Left", kind: "slider", default: 10, min: 0, max: 95, step: 1, unit: "%" }, { id: "y", label: "Top", kind: "slider", default: 10, min: 0, max: 95, step: 1, unit: "%" },
      { id: "width", label: "Width", kind: "slider", default: 80, min: 5, max: 100, step: 1, unit: "%" }, { id: "height", label: "Height", kind: "slider", default: 80, min: 5, max: 100, step: 1, unit: "%" },
    ] },
  { type: "image.resize", version: 1, title: "Resize", description: "Change size, shape or file format.", category: "media", icon: "Scaling", cost: "free", keywords: "scale convert format webp png jpg",
    inputs: [p("image", "Image", "image", { required: true })], outputs: [p("image", "Image", "image")],
    params: [
      { id: "width", label: "Width", kind: "number", default: 1080, min: 16, max: 4096, unit: "px" }, { id: "height", label: "Height", kind: "number", default: 1080, min: 16, max: 4096, unit: "px" },
      { id: "fit", label: "Fit", kind: "select", default: "cover", options: [{ value: "cover", label: "Fill and crop" }, { value: "contain", label: "Fit inside" }] },
      { id: "format", label: "Format", kind: "select", default: "webp", options: ["webp", "png", "jpeg"].map((v) => ({ value: v, label: v.toUpperCase() })) },
    ] },
  { type: "image.text", version: 1, title: "Add text", description: "Place a headline on an image. The text is drawn, so spelling is always right.", category: "media", icon: "CaseSensitive", cost: "free", keywords: "overlay poster headline caption title watermark",
    inputs: [p("image", "Image", "image", { required: true }), p("text", "Headline", "text"), p("subtext", "Small text", "text")], outputs: [p("image", "Image", "image")],
    params: [
      { id: "text", label: "Headline", kind: "text", default: "", placeholder: "Quiet mornings", max: 200 }, { id: "subtext", label: "Small text", kind: "text", default: "", max: 300 },
      { id: "position", label: "Position", kind: "select", default: "bottom", options: ["top", "center", "bottom"].map((v) => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1) })) },
      { id: "size", label: "Size", kind: "slider", default: 8, min: 3, max: 16, step: 1, unit: "%" },
      { id: "color", label: "Colour", kind: "select", default: "white", options: [{ value: "white", label: "White" }, { value: "black", label: "Black" }] },
      { id: "shade", label: "Darken behind text", kind: "toggle", default: true },
    ] },
  { type: "image.upscale", version: 1, title: "Enhance", description: "Enlarge and sharpen an image.", category: "media", icon: "ZoomIn", cost: "free", keywords: "upscale enlarge sharpen resolution",
    inputs: [p("image", "Image", "image", { required: true })], outputs: [p("image", "Image", "image")],
    params: [
      { id: "scale", label: "Scale", kind: "select", default: "2", options: [{ value: "2", label: "2x" }, { value: "4", label: "4x" }] },
      { id: "sharpen", label: "Sharpness", kind: "slider", default: 50, min: 0, max: 100, step: 5, unit: "%" },
      { id: "denoise", label: "Remove noise", kind: "toggle", default: false },
    ] },
  { type: "video.frames", version: 1, title: "Extract frames", description: "Take still images from a video, evenly spaced or at one moment.", category: "media", icon: "Film", cost: "free", keywords: "screenshot still thumbnail",
    inputs: [p("video", "Video", "video", { required: true })], outputs: [p("images", "Frames", "image")],
    params: [
      { id: "count", label: "Frames", kind: "slider", default: 3, min: 1, max: 8, step: 1 },
      { id: "at", label: "Exact moment", kind: "text", default: "", placeholder: "Optional: 12.5 or 50%", help: "Used when Frames is 1.", max: 12 },
    ] },

  // Logic
  { type: "logic.template", version: 1, title: "Combine text", description: "Build text from several inputs. Write {a}, {b} and {c} where they should go.", category: "logic", icon: "Braces", cost: "instant", keywords: "template merge join concat format",
    inputs: [p("a", "a", "text"), p("b", "b", "text"), p("c", "c", "text")], outputs: [p("text", "Text", "text")],
    params: [{ id: "template", label: "Text", kind: "textarea", default: "{a}\n\n{b}", max: 20000 }] },
  { type: "logic.split", version: 1, title: "Split into list", description: "Cut text into items. Everything after this node runs once per item.", category: "logic", icon: "SplitSquareVertical", cost: "instant", keywords: "lines batch foreach loop",
    inputs: [p("text", "Text", "text", { required: true })], outputs: [p("items", "Items", "text")],
    params: [
      { id: "by", label: "Split by", kind: "select", default: "line", options: [{ value: "line", label: "Line" }, { value: "paragraph", label: "Paragraph" }, { value: "comma", label: "Comma" }] },
      { id: "limit", label: "Most items", kind: "slider", default: 6, min: 1, max: 12, step: 1 },
    ] },
  { type: "logic.router", version: 1, title: "If", description: "Send text one way or the other, depending on what it contains.", category: "logic", icon: "GitFork", cost: "instant", keywords: "condition branch switch router",
    inputs: [p("text", "Text", "text", { required: true })], outputs: [p("yes", "Yes", "text"), p("no", "No", "text")],
    params: [
      { id: "test", label: "Condition", kind: "select", default: "contains", options: [{ value: "contains", label: "Contains" }, { value: "equals", label: "Is exactly" }, { value: "longer", label: "Is longer than (characters)" }, { value: "matches", label: "Matches pattern" }] },
      { id: "value", label: "Value", kind: "text", default: "", max: 300 },
    ] },
  { type: "logic.approval", version: 1, title: "Approval", description: "Pause until a person says yes. Waiting costs nothing.", category: "logic", icon: "UserCheck", cost: "instant", keywords: "human review confirm wait",
    inputs: [p("text", "Text", "text"), p("image", "Image", "image")], outputs: [p("text", "Text", "text"), p("image", "Image", "image")],
    params: [{ id: "question", label: "Question", kind: "text", default: "Continue with this?", max: 300 }] },
  { type: "logic.workflow", version: 1, title: "Sub-workflow", description: "Use one of your other workflows as a single node.", category: "logic", icon: "Workflow", cost: "free", keywords: "nested reuse component",
    inputs: [], outputs: [], params: [{ id: "workflow", label: "Workflow", kind: "workflow", default: null }] },
  { type: "output", version: 1, title: "Result", description: "Marks a final result. Published apps show these.", category: "logic", icon: "Flag", cost: "instant", keywords: "output final end",
    inputs: [p("text", "Text", "text", { multiple: true }), p("image", "Images", "image", { multiple: true }), p("video", "Video", "video", { multiple: true }), p("audio", "Audio", "audio", { multiple: true })],
    outputs: [p("text", "Text", "text"), p("image", "Images", "image"), p("video", "Video", "video"), p("audio", "Audio", "audio")], params: [] },

  // Canvas
  { type: "note", version: 1, title: "Note", description: "A sticky note for people reading the canvas.", category: "canvas", icon: "StickyNote", cost: "instant", decorative: true, keywords: "comment",
    inputs: [], outputs: [], params: [{ id: "text", label: "Note", kind: "textarea", default: "", placeholder: "Write a note", max: 4000 }] },
  { type: "frame", version: 1, title: "Frame", description: "A labelled area that keeps related nodes together.", category: "canvas", icon: "Frame", cost: "instant", decorative: true, keywords: "group section",
    inputs: [], outputs: [], params: [] },
];

const BY_TYPE = new Map(NODE_DEFS.map((d) => [d.type, d]));
export const getDef = (type: string): NodeDef | undefined => BY_TYPE.get(type);

export const CATEGORY_LABEL = { input: "Inputs", ai: "AI", media: "Media", logic: "Logic", canvas: "Canvas" } as const;

/** What a sub-workflow node remembers about the workflow it wraps. */
export interface SubflowRef { id: string; name: string; inputs: PortDef[]; outputs: PortDef[] }

/** Ports of one node. Sub-workflows get theirs from the workflow they wrap. */
export function portsOf(node: Pick<GraphNode, "type" | "params">): { inputs: PortDef[]; outputs: PortDef[] } {
  const def = getDef(node.type);
  if (!def) return { inputs: [], outputs: [] };
  if (node.type === "logic.workflow") {
    const ref = node.params.workflow as SubflowRef | null;
    return { inputs: ref?.inputs ?? [], outputs: ref?.outputs ?? [] };
  }
  return def;
}

export const defaultParams = (def: NodeDef): Record<string, unknown> => Object.fromEntries(def.params.map((q) => [q.id, q.default]));

/** The inputs and results a workflow offers to people who use it as an app, an API or a sub-workflow. */
export function workflowInterface(graph: Graph): { inputs: (PortDef & { node: GraphNode })[]; outputs: (PortDef & { node: GraphNode })[] } {
  const byPosition = [...graph.nodes].sort((a, b) => a.y - b.y || a.x - b.x);
  const title = (n: GraphNode) => n.title || getDef(n.type)?.title || n.type;
  const inputs = byPosition.filter((n) => n.exposed && n.type.startsWith("input."))
    .map((node) => ({ id: node.id, label: title(node), type: getDef(node.type)!.outputs[0]!.type, node }));
  const outputs = byPosition.filter((n) => n.type === "output")
    .flatMap((node) => getDef("output")!.inputs.filter((q) => graph.edges.some((e) => e.to === node.id && e.toPort === q.id))
      .map((q) => ({ id: `${node.id}:${q.id}`, label: title(node), type: q.type, node })));
  return { inputs, outputs };
}

export const isMedia = (v: Value): v is Extract<Value, { asset: string }> => v.t === "image" || v.t === "video" || v.t === "audio";
export const toText = (v: Value): string => (v.t === "text" ? v.text : v.t === "data" ? (typeof v.json === "string" ? v.json : JSON.stringify(v.json, null, 2)) : "");
