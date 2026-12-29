import { applyAll, type Command } from "@/engine/commands";
import { tidy } from "@/engine/layout";
import { EMPTY_GRAPH, type Graph, type Value } from "@/engine/types";

export type TemplateGroup = "Marketing" | "Writing" | "Images" | "Video and audio" | "Research";
export interface Template { id: string; name: string; tagline: string; group: TemplateGroup; needs?: string; keywords: string; graph: Graph }

/** Sample files ship with the site. Their ids start with "tpl_" and anyone may read them. */
export const SAMPLE = {
  mug: { t: "image", asset: "tpl_mug.webp", hash: "tpl_mug.webp", w: 1024, h: 1024, name: "Ceramic mug" },
  desk: { t: "image", asset: "tpl_desk.webp", hash: "tpl_desk.webp", w: 1216, h: 816, name: "Desk by a window" },
  clip: { t: "video", asset: "tpl_clip.mp4", hash: "tpl_clip.mp4", sec: 8, name: "Sample clip" },
  talk: { t: "audio", asset: "tpl_talk.wav", hash: "tpl_talk.wav", sec: 20, name: "Sample meeting" },
} satisfies Record<string, Value & { name: string }>;

const n = (id: string, type: string, title: string, params: Record<string, unknown> = {}, exposed = false): Command => ({ do: "add", id, type, title, params, exposed });
/** "a.text > b.prompt" */
const w = (...wires: string[]): Command[] => wires.map((s) => { const [a, b] = s.split(" > ") as [string, string], [from, fromPort] = a.split(".") as [string, string], [to, toPort] = b.split(".") as [string, string]; return { do: "connect", from, fromPort, to, toPort }; });
const make = (...list: (Command | Command[])[]): Graph => { const g = applyAll(EMPTY_GRAPH, list.flat()); return applyAll(g, [{ do: "move", to: tidy(g) }]); };

export const TEMPLATES: Template[] = [
  { id: "ad-posters", name: "Product photo to three ad posters", tagline: "One photo and a short brief become three finished posters.", group: "Marketing", keywords: "ad advert poster product photo marketing headline campaign banner three",
    graph: make(
      n("photo", "input.image", "Product photo", { asset: SAMPLE.mug }, true), n("brief", "input.text", "Brief", { text: "A handmade ceramic mug for slow mornings. Calm, warm, honest. For people who care about small rituals." }, true),
      n("scene", "ai.edit", "New scene", { prompt: "Place this product on a warm wooden table beside a window, soft morning light, gentle steam, shallow depth of field, photographic", ratio: "4:5" }),
      n("lines", "ai.list", "Three headlines", { prompt: "Write short advert headlines for this product. At most five words each. No quotation marks, no exclamation marks.", count: 3 }),
      n("poster", "image.text", "Set the headline", { position: "bottom", size: 9 }), n("out", "output", "Posters"),
      w("photo.image > scene.images", "brief.text > lines.context", "scene.image > poster.image", "lines.items > poster.text", "poster.image > out.image")) },
  { id: "content-kit", name: "One idea to article, cover and posts", tagline: "Start with a sentence and leave with a week of content.", group: "Writing", keywords: "blog post article cover image social linkedin tweet content idea newsletter",
    graph: make(
      n("idea", "input.text", "Idea", { text: "Why small teams should write down their decisions" }, true),
      n("outline", "ai.text", "Outline", { prompt: "Create an outline for a short article: a working title and four sections, each with one line on its point." }),
      n("article", "ai.text", "Article", { prompt: "Write the article from this outline. About 450 words, plain English, concrete examples, short paragraphs.", maxTokens: 3072 }),
      n("posts", "ai.text", "Social posts", { prompt: "Write three social posts that promote this article: one for LinkedIn (80 words), one for X (under 280 characters), one question for a community." }),
      n("cover", "ai.image", "Cover", { prompt: "Editorial illustration for an article cover, abstract paper shapes, muted colours, generous empty space, no words", ratio: "16:9" }),
      n("out1", "output", "Article"), n("out2", "output", "Posts"), n("out3", "output", "Cover"),
      w("idea.text > outline.context", "outline.text > article.context", "article.text > posts.context", "idea.text > cover.style", "article.text > out1.text", "posts.text > out2.text", "cover.image > out3.image")) },
  { id: "captions", name: "Photo to captions in five languages", tagline: "Describe a photo once and publish it everywhere.", group: "Marketing", keywords: "caption translate language instagram photo multilingual localise spanish hindi",
    graph: make(
      n("photo", "input.image", "Photo", { asset: SAMPLE.desk }, true), n("langs", "input.text", "Languages", { text: "English\nSpanish\nHindi\nFrench\nJapanese" }, true),
      n("look", "ai.text", "Look closely", { prompt: "Describe this photo in two sentences: subject, light and mood." }), n("each", "logic.split", "One per language"),
      n("write", "ai.text", "Write caption", { system: "You write short, natural social captions like a native speaker. Return only the caption, in the language named in the prompt." }), n("out", "output", "Captions"),
      w("photo.image > look.images", "langs.text > each.text", "each.items > write.prompt", "look.text > write.context", "write.text > out.text")) },
  { id: "storyboard", name: "Script to storyboard", tagline: "Turn a scene into drawn frames before you film.", group: "Video and audio", keywords: "storyboard script film scene frames shots movie comic",
    graph: make(
      n("script", "input.text", "Script", { text: "A cyclist rides through a sleeping city before sunrise. She stops at a bakery as the lights come on, buys one loaf, and rides on as the sky turns gold." }, true),
      n("shots", "ai.list", "Shot list", { prompt: "Break this script into shots. Describe each as one image: framing, subject, action and light. Repeat what the main character wears in every shot.", count: 4 }),
      n("draw", "ai.image", "Draw each shot", { style: "Loose pencil and ink storyboard frame, grey wash, one accent colour", ratio: "16:9" }), n("out", "output", "Storyboard"),
      w("script.text > shots.context", "shots.items > draw.prompt", "draw.image > out.image")) },
  { id: "video-chapters", name: "Video to chapters and thumbnails", tagline: "Pull stills from a clip and get a title and description.", group: "Video and audio", keywords: "video youtube chapters thumbnail summary frames description clip",
    graph: make(
      n("clip", "input.video", "Video", { asset: SAMPLE.clip }, true), n("stills", "video.frames", "Take four stills", { count: 4 }),
      n("read", "ai.text", "Title and chapters", { prompt: "These stills are in order from one video. Write a title, a two-sentence description, and one chapter line per still." }), n("out1", "output", "Thumbnails"), n("out2", "output", "Text"),
      w("clip.video > stills.video", "stills.images > read.images", "stills.images > out1.image", "read.text > out2.text")) },
  { id: "prompt-compare", name: "Three prompts, one judge", tagline: "Try three approaches at once and let AI pick the best.", group: "Writing", keywords: "compare prompts judge evaluate best variants test",
    graph: make(
      n("task", "input.text", "Task", { text: "Explain compound interest to a 12-year-old in under 80 words." }, true),
      n("a", "ai.text", "With a story", { system: "Teach with one short story." }), n("b", "ai.text", "With numbers", { system: "Teach with one worked example using small numbers." }), n("c", "ai.text", "With a picture", { system: "Teach with one vivid comparison." }),
      n("judge", "ai.text", "Pick the best", { prompt: "These are three answers to the same task. Name the best one, explain why in two sentences, then give an improved final version.", temperature: 0.2 }), n("out", "output", "Final answer"),
      w("task.text > a.prompt", "task.text > b.prompt", "task.text > c.prompt", "a.text > judge.context", "b.text > judge.context", "c.text > judge.context", "judge.text > out.text")) },
  { id: "brand-kit", name: "Brand kit from a sentence", tagline: "Names, voice, colours and a mood image.", group: "Marketing", keywords: "brand logo name identity colours palette voice startup moodboard",
    graph: make(
      n("about", "input.text", "What is it?", { text: "A neighbourhood tool library where people borrow instead of buy" }, true),
      n("names", "ai.list", "Name ideas", { prompt: "Suggest brand names. One or two words, easy to say, no made-up spellings. Add a five-word reason after a colon.", count: 5 }),
      n("voice", "ai.text", "Voice and colours", { prompt: "Write a small brand guide: three voice rules with an example line each, and a palette of four colours with hex codes and what each is for." }),
      n("mood", "ai.image", "Mood image", { style: "Brand mood photograph, natural light, real materials, calm composition, no words", ratio: "3:2" }), n("out1", "output", "Names"), n("out2", "output", "Guide"), n("out3", "output", "Mood"),
      w("about.text > names.context", "about.text > voice.context", "about.text > mood.prompt", "names.items > out1.text", "voice.text > out2.text", "mood.image > out3.image")) },
  { id: "article-audio", name: "Article to audio", tagline: "Turn a web page into a two-minute listen.", group: "Video and audio", keywords: "podcast audio listen web page article speech narrate url",
    graph: make(
      n("page", "input.web", "Article address", { url: "https://en.wikipedia.org/wiki/Loft" }, false), n("script", "ai.text", "Write the script", { prompt: "Rewrite this page as a friendly spoken script of about 180 words. No headings, no lists, no web addresses." }),
      n("voice", "ai.speech", "Record it", { voice: "Aoede", tone: "Warm and unhurried" }), n("out1", "output", "Listen"), n("out2", "output", "Script"),
      w("page.text > script.context", "script.text > voice.text", "voice.audio > out1.audio", "script.text > out2.text")) },
  { id: "meeting-notes", name: "Recording to notes and actions", tagline: "Upload a recording and get what was decided and who does what.", group: "Video and audio", keywords: "meeting notes transcript action items recording summary audio",
    graph: make(
      n("rec", "input.audio", "Recording", { asset: SAMPLE.talk }, true), n("words", "ai.transcribe", "Transcribe"),
      n("notes", "ai.text", "Notes", { prompt: "Summarise this meeting: decisions first, then open questions. Only include what was said.", temperature: 0.2 }),
      n("todo", "ai.text", "Actions", { prompt: "List every action as: person, task, date. Write \"not said\" where something is missing.", temperature: 0.1 }), n("out1", "output", "Notes"), n("out2", "output", "Actions"),
      w("rec.audio > words.audio", "words.text > notes.context", "words.text > todo.context", "notes.text > out1.text", "todo.text > out2.text")) },
  { id: "research-brief", name: "Research agent with sources", tagline: "Give it a question and pages to read. Get a short, sourced brief.", group: "Research", keywords: "research agent sources web compare brief report question",
    graph: make(
      n("ask", "input.text", "Question", { text: "What are the main differences between SQLite and PostgreSQL for a small web app?" }, true), n("links", "input.text", "Pages to read", { text: "https://www.sqlite.org/whentouse.html\nhttps://en.wikipedia.org/wiki/PostgreSQL" }, true),
      n("agent", "ai.agent", "Research", { maxSteps: 6 }), n("brief", "ai.text", "Tidy the brief", { prompt: "Rewrite this as a one-page brief: the answer first, then up to five points, then sources. Do not add facts.", temperature: 0.2 }), n("out", "output", "Brief"),
      w("ask.text > agent.goal", "links.text > agent.context", "agent.text > brief.context", "brief.text > out.text")) },
  { id: "restyle-approve", name: "Restyle with your approval", tagline: "Preview a new look, say yes, then get the large version.", group: "Images", keywords: "restyle edit image approve review enhance upscale style",
    graph: make(
      n("photo", "input.image", "Photo", { asset: SAMPLE.desk }, true), n("style", "input.text", "New look", { text: "Repaint this scene as a gouache travel poster with flat shapes and warm evening colours" }, true),
      n("edit", "ai.edit", "Restyle", { ratio: "3:2" }), n("ok", "logic.approval", "Happy with it?", { question: "Use this version?" }), n("big", "image.upscale", "Enlarge", { scale: "2" }), n("out", "output", "Final image"),
      w("photo.image > edit.images", "style.text > edit.prompt", "edit.image > ok.image", "ok.image > big.image", "big.image > out.image")) },
  { id: "cover-letter", name: "CV and job post to cover letter", tagline: "Finds the real overlap first, then writes.", group: "Writing", keywords: "cover letter cv resume job application career",
    graph: make(
      n("cv", "input.text", "Your CV", { text: "Sam Lee. Frontend developer, 3 years. React, TypeScript, accessibility. Led a design system used by 6 teams. Cut page load time by 40% at Fernway." }, true),
      n("job", "input.text", "Job post", { text: "Product engineer at a small education company. You care about speed and accessibility, work directly with teachers, and enjoy owning features from idea to release." }, true),
      n("match", "ai.text", "Find the overlap", { prompt: "The first input is a CV, the second is a job post. List the three strongest honest matches with evidence from the CV, and one gap to address.", temperature: 0.2 }),
      n("letter", "ai.text", "Write the letter", { prompt: "Write a cover letter of at most 220 words from these notes. Specific, warm, no clichés. Do not invent experience." }), n("out", "output", "Letter"),
      w("cv.text > match.context", "job.text > match.context", "match.text > letter.context", "letter.text > out.text")) },
];
export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id);

/** Best matches for a sentence, by words in common. */
export function findTemplates(query: string, limit = 3): Template[] {
  const words = query.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  const score = (t: Template) => { const hay = `${t.name} ${t.keywords}`.toLowerCase().split(/\W+/); return words.filter((q) => hay.some((h) => h === q || (q.length > 4 && h.startsWith(q.slice(0, -1))))).length; };
  return TEMPLATES.map((t) => [t, score(t)] as const).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([t]) => t);
}
