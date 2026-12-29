# Nodeloft: product and build plan

Version 1, 29 December 2026. Nodeloft replaces NextFlow.

> **One line:** describe what you want, watch an agent build the workflow on a canvas, run it, and share it as an app, an API or a tool inside Claude and ChatGPT.

---

## 0. Status, 30 December 2026

Phases 1 to 7 are built and live at [nodeloft.vercel.app](https://nodeloft.vercel.app) with real models. All 14 live checks (7 tests, run twice) passed from GitHub's servers. The agent built the right workflow for 27 of 30 test requests on free models; the other 3 hit overloaded providers. The old address redirects here, so the problems listed in section 2 describe a version that is no longer served.

**Built differently from the plan**

| Plan | Built | Why |
|---|---|---|
| Enhancer uses an AI upscaler in the browser | Enlarges and sharpens on the server, up to 4096 px | Dependable everywhere and free. It does not invent detail, and the page does not claim that it does |
| Agent runs as a durable workflow | A live request of up to 5 minutes, with the conversation saved | Agent turns are short. A lost connection loses one reply, never the canvas |
| MCP sign-in with OAuth | A Nodeloft key in the request header | Works in Claude Code and most MCP apps. The Claude website needs OAuth, which can be added later |
| Agent test set of 50 | 30 cases, 10 of them changes to existing workflows | Fits the free quota in one go |

---

## 1. Decisions

| Topic | Decision | Who decided |
|---|---|---|
| Name | **Nodeloft**. "Nextflow" is a registered trademark of Seqera Labs, who also make a workflow tool | You |
| Product | Creative canvas (text, image, video) with an agent that builds workflows | You |
| Budget | Zero. Text and images on free tiers, video with the visitor's own key | You |
| Address | `nodeloft.vercel.app` for now (not in use when checked) | You |
| Logo | A, the wired N | You |
| Home page | Live canvas first, then a scroll story | You |
| Extras | Compare variants, version history, public gallery | You |
| Code | New public GitHub repo `nodeloft`; the old repo stays private | You |
| Engine, database, login, storage, models | Sections 5 to 8 | Me, reasons included |
| Live multiplayer | Not in this version. The edit system (5.1) leaves room for it | Me |

"Answer" in your message is read as **Enhancer**, the third tool in the old sidebar.

---

## 2. Where things stand today

Tested on the live site on 29 December 2026 with a temporary account, since deleted. Code references are to the old repo.

### Broken in production

| Problem | Evidence |
|---|---|
| The background engine never runs | Trigger.dev answers `No matching branch env`. The error is returned but never shown, and every run uses a fallback |
| Crop fails every time | `spawnSync ffprobe ENOENT`: FFmpeg is not on the server. Extract Frame needs the same missing programs |
| Assets cannot be saved | Upload signing returns 503 `Transloadit not configured`. The fallback is then rejected by the assets API with a 500 |
| 6 of 11 templates cannot finish | Five need Crop or Extract Frame, one uses a model that is gone |
| 2 of 5 models are gone | `gemini-2.0-flash` and `gemini-2.5-pro` returned 404. `gemini-flash-latest` returned 503 when tested |
| Link previews and search fail | Bots without cookies hit an endless redirect caused by Clerk's development mode |

### Wrong results (each proven by running the code)

| Problem | Where |
|---|---|
| Several images wired into one LLM: only the last is sent | `src/lib/engine.ts:98` |
| A failed node still gives a "COMPLETED" run, and later nodes run anyway | `src/lib/executor.ts:50` |
| One drag creates 50 undo steps and wipes the history | `src/stores/workflow-store.ts:326` |
| Undo after opening a workflow jumps back to the previous workflow | same |
| All connection ports are blue; type colours never show | `src/components/nodes/base-node.tsx:55`, `globals.css` |

### Found by reading the code

- If Trigger.dev did work, any failure would run the **whole workflow a second time** in the fallback.
- Images above roughly 1 MB (inline) are cut off mid-file before they reach the model, which corrupts them.
- The temperature slider is never sent. Autosave says "Saved" even when saving failed. Share copies a link that only the owner can open.
- The server downloads any address typed into a node, which could expose internal services (SSRF).
- There is no way to stop a run, and results do not stream.
- One node type is spread over **14 files**, and each node's logic exists twice.
- **4,523 of 13,417 lines** are placeholder pages: tools, credits, usage, pricing, blog, settings.
- 51 known package vulnerabilities (2 critical, 27 high). No CI.

### Worth keeping

The dark visual style, the node card look, light/dark themes, the graph helper functions and their tests, and the idea of running a selected part of a graph.

---

## 3. What makes Nodeloft different

1. **Only what changed runs again.** Every result is stored under a fingerprint of its inputs. Change one prompt and only that node and the ones after it run.
2. **An agent that edits like a person.** It uses the same edit commands as you, shows its changes as a preview, checks them before running, and is scored by an automated test set.
3. **One workflow, four ways to use it:** on the canvas, as a simple app page, as an API, and as a tool inside Claude or ChatGPT (MCP).

**An honest look at the competition:** Krea Nodes already has an agent, app pages, an API and MCP, and Flora has an agent with an approval step. The feature list alone will not set Nodeloft apart. These things can:

- You can try it without logging in, for free.
- Repeat runs are instant, and the canvas shows why (what was cached, what ran, how long, what it cost).
- The agent's test scores are public.
- The code is open, so an engineer can read how it works.

---

## 4. What goes, what stays, what becomes real

| Today | Plan |
|---|---|
| Node Editor, Templates, Assets | **Core.** Rebuilt (sections 5 to 10) |
| Image | **Real.** Cloudflare FLUX models, free tier |
| Edit | **Real.** FLUX.2 klein 4B, free tier. It shrinks input images to about 512 px, so fine detail needs a stronger model with your own key |
| Enhancer | **Real after a prototype.** Upscaling in the visitor's browser. If quality or speed is poor, it needs an own key |
| Video | **Real with your own key.** No free option exists |
| Nano Banana | Becomes one model choice inside Image, with your own key |
| Train LoRA, Realtime, Lipsync, Motion Transfer, 3D, Video Restyle | **Removed** |
| Fake credits, sessions, profile, usage numbers | **Removed.** Replaced by real usage from the database |
| Pricing, blog, fake login page | **Removed** |

**Every tool page is a published workflow.** Image, Edit, Enhance and Video run on the same engine as the canvas, and each has an "Open on canvas" button. There is no second system to maintain.

---

## 5. Architecture

![Nodeloft architecture](design/architecture.png)

### 5.1 One definition per node, one way to edit

Each node is one file. Everything else is generated from it: ports, settings form, validation, cost estimate, the agent's knowledge, API docs and MCP schema.

```ts
export const cropImage = defineNode({
  type: "image.crop",
  version: 1,
  title: "Crop image",
  inputs:  { image: port.image({ required: true }) },
  params:  z.object({ x: pct(0), y: pct(0), width: pct(100), height: pct(100) }),
  outputs: { image: port.image() },
  cost:    () => free(),
  preview: cropInBrowser,   // instant, while dragging the crop box
  run:     cropOnServer,    // the real result, also used by API and MCP
});
```

Adding a node goes from touching 14 files to adding one.

All changes, from you or the agent, are small **commands**: `addNode`, `setParam`, `connect`, `remove`, `group`. Undo, autosave, version history and the agent's preview all use the same list. This is also what would make multiplayer possible later.

### 5.2 The engine

One engine replaces Trigger.dev and the fallback. It runs on **Vercel Workflows** (the open-source Workflow SDK), inside the same deployment.

```ts
export async function runGraph(plan: Plan) {
  "use workflow";
  const results = new Map<string, Promise<NodeResult>>();
  for (const node of plan.order) {
    results.set(node.id, (async () => {
      const inputs = await Promise.all(node.needs.map((id) => results.get(id)!));
      return inputs.some(isFailed) ? skipped(node) : runNode(plan.runId, node, inputs);
    })());
  }
  await Promise.all(results.values());
  await finishRun(plan.runId);
}
```

- **Each node starts as soon as its own inputs are ready.** Today a fast branch waits for the slowest node in its level.
- **Honest statuses:** done, partly failed, failed, cancelled. Nodes after a failure are skipped with a reason.
- **Several wires into one input** become an ordered list. This fixes the lost images.
- **Retries** only for temporary errors, a time limit per node, and a Stop button that works.
- **Pause for approval:** a run can wait for a person without using compute.
- **Survives refreshes and deploys.**

*Why not repair Trigger.dev?* It is a good product, but it means a second deployment that can drift out of sync, which is exactly how production broke. It also has no advantage here, because our longest steps fit in Vercel's 300-second limit. The engine core is plain TypeScript, so it could move later.

### 5.3 Live updates

Today three polling loops sit inside each other (every 600 ms, 1,000 ms and 1,500 ms). The new design has **one stream per run**: node started, text so far, result ready, failed, finished. After a refresh the browser continues from the last event it received.

### 5.4 The result cache

- Fingerprint = node type and version + settings + fingerprints of the inputs + model.
- If every node is cached, the run is answered from the database without starting the engine or calling any AI.
- **Re-roll** asks for a new result on purpose. **Pin** keeps a result fixed.
- Templates come with saved results, so they open finished and cost nothing.

### 5.5 Data

| Table | Holds |
|---|---|
| `workflow`, `workflow_version` | The current draft with a revision number, and saved versions (by you, by the agent, or automatic) |
| `run`, `node_run` | Status, timing, tokens, cost, cache hits, errors |
| `node_cache` | Fingerprint to result |
| `asset` | Files, size, dimensions, where each came from and where it is used |
| `app`, `gallery_item` | Published versions, public listing, remixes, reports |
| `api_key`, `provider_key` | Hashed Nodeloft keys, encrypted provider keys |
| `usage_counter` | Daily limits per person and for the whole site |
| `agent_thread`, `agent_message` | Conversations with the agent |

If the same workflow is open in two tabs, the revision number stops one from silently overwriting the other.

### 5.6 Stack

| Part | Today | New | Reason |
|---|---|---|---|
| App | Next.js 16.2 | Next.js 16.5, React 19.3, TypeScript 7 | Current versions, clears known vulnerabilities |
| Canvas | React Flow 12 | React Flow 13 | Released in November, focused on fewer re-renders |
| Engine | Trigger.dev + fallback | Workflow SDK | Same deployment, built-in resumable streams, 50,000 free events a month |
| AI | Old Google SDK | AI SDK 7 | One interface for Gemini, Claude, OpenAI and others |
| Login | Clerk (development mode) | Better Auth 1.7 | Works on vercel.app, has guest sessions, includes MCP sign-in |
| Database | Prisma + Neon | Drizzle + Neon, Singapore | Lighter start-up, closer to you |
| Files | Transloadit + Vercel Blob | Cloudflare R2 | Vercel Blob's free plan stops at 2,000 uploads a month and then blocks access for 30 days |
| Images | None | Cloudflare Workers AI | Free daily allowance |
| Image and video processing | FFmpeg (missing) | Sharp, plus a bundled FFmpeg for video frames | Works on the server without extra setup |

Outside companies drop from six to four: Vercel, Neon, Cloudflare and Google.

---

## 6. The agent

### 6.1 How it works

1. **Understand:** reads the request, the current canvas, the selection and the last error.
2. **Start well:** looks for a template that is close before starting from nothing.
3. **Edit:** sends small commands, never raw canvas data.
4. **Check:** the same checker as the editor looks for wrong types, loops, missing inputs and cost.
5. **Repair:** fixes its own mistakes, up to three times.
6. **Preview:** shows changes as see-through "ghost" nodes with an estimated cost.
7. **Run and look:** runs after approval, reads the results, then finishes or fixes.

### 6.2 Three modes

| Mode | Behaviour |
|---|---|
| Ask | Answers and suggests. Changes nothing |
| **Plan (default)** | Shows the preview and waits for approval |
| Auto | Builds and runs within a spending limit you set |

### 6.3 Its tools

| Tool | Purpose | Approval |
|---|---|---|
| `search_nodes`, `get_node` | Look up what exists. Full details only on request, which keeps prompts small | No |
| `search_templates`, `search_assets` | Reuse known-good workflows and your files | No |
| `edit_graph` | Apply commands | In Plan mode |
| `check_graph` | Get exact errors and the cost | No |
| `run_nodes` | Run part or all of the graph | If it costs money or passes the limit |
| `read_run` | Read outputs, errors and timings | No |
| `ask_user` | One multiple-choice question on the canvas | Not needed |

### 6.4 Where it appears

- **Prompt box** on the home page and dashboard: a sentence becomes a workflow.
- **Side panel** in the editor: "make the posters square", "add a Japanese version".
- **Fix with agent** on any failed node.
- **Agent node** inside a workflow: works in a loop with chosen tools (web page reader, another workflow, an MCP server) and a step limit.

### 6.5 Models

- Default: a free-tier Gemini model, picked by the test set below from `gemini-3.8-flash`, `gemini-4-hydrogen` and `gemini-helium`.
- Backup: `gemini-3.5-flash-lite`.
- Own key: Claude, OpenAI or paid Gemini models, through the same code.

### 6.6 Proof that it works

A set of about 50 requests with checkable answers, such as "must contain an image node", "must be valid" and "must cost nothing". It runs when the prompt, tools or model change.

| Measure | Target |
|---|---|
| Valid workflow at the first attempt | 85% or more |
| Valid after self-repair | 97% or more |
| Uses the right kinds of nodes | 90% or more |
| First visible edit | Under 3 seconds |

The scores are published on the `/engineering` page. If a target is missed, the real number is shown.

### 6.7 Safety

Text from web pages and files is treated as data, never as instructions. The agent can only reach the current user's workflow and files. Paid runs always need approval outside Auto mode, and Auto has a hard limit.

---

## 7. The editor

**Reading the canvas**
- Each port sits next to the field it feeds, coloured by type: text blue, image green, video orange, audio pink, data grey.
- Node cards show the **result first**. Detailed settings move to a panel on the right.
- While dragging a wire, ports that fit light up. Dropping it on empty space offers only nodes that fit.

**Building**
- Add nodes with `/`, double-click or Cmd+K. Tidy layout, align, group into frames, sticky notes, collapse a group into a sub-workflow.
- Paste an image, a link or text straight onto the canvas and the right node appears.
- One drag is one undo. Undo never leaves the current workflow.

**Running**
- Run all, run selected, run from here, stop, re-roll, pin.
- A timeline shows when each node ran, how long it took, tokens, cost, and what came from the cache.
- Errors say what happened and what to do next.

**Saving**
- Edits apply instantly and are saved as small changes in the background. If the connection drops, they stay in the browser and sync later. "Saved" appears only after the server confirms.
- **Version history:** automatic versions, named versions, a visual comparison (added, changed, removed) and restore.

**Compare variants**
- Pick a node, choose several models or prompts, and run them together. See the results side by side with time and cost, then keep the best.

**Access**
- Keyboard use, visible focus, screen-reader labels, and reduced motion are supported. Phones get a read-only canvas, while app pages work fully on phones.

---

## 8. Nodes in version 1

| Group | Nodes |
|---|---|
| Inputs | Text, Image, Video, Web page |
| AI | Ask AI (text, vision, structured data), Generate image, Edit image, Generate video (own key), Speech, Transcribe, Agent |
| Media | Crop, Resize, Text overlay, Extract frames, Upscale (after prototype) |
| Logic | Template text, List (run once per item), Router (if), Approval, Sub-workflow, Output |

Speech has a Gemini free tier. Transcription uses Cloudflare's daily allowance.

---

## 9. Templates, publishing and gallery

### 9.1 Templates

Twelve strong templates replace the current eleven. Each opens with finished results, has a cover made from its real output, and is **run by an automated test**, so a broken template cannot ship.

1. Product photo to three ad posters (the home page demo)
2. One idea to blog post, cover image and social posts
3. Photo to captions in five languages
4. Script to storyboard
5. Video to chapters and thumbnails
6. Three prompts, side by side
7. Brand kit from a sentence
8. Article to podcast audio
9. Recording to notes and action items
10. Research agent with sources
11. Image restyle with an approval step
12. CV and job post to a tailored cover letter

### 9.2 Publishing

Publishing freezes a version, so later edits do not break anything that uses it.

| As | What people get |
|---|---|
| App | A page with only the inputs you choose, at `/a/your-app`. Works on phones |
| API | An address and a key, with copy-paste examples and live results |
| MCP tool | Connect Nodeloft to Claude or ChatGPT and your workflows appear as tools |

### 9.3 Public gallery

Publish to the gallery, open any item with its results, and **Remix** it into your own copy. Private files and keys are never included. Every item has a report button, and new items are checked before they are listed.

---

## 10. Assets

- Direct uploads to storage with progress, retry and duplicate detection.
- Generated results are saved automatically, with the workflow and settings that made them.
- Search, folders, favourites, type filters, multi-select, and "used in these workflows".
- Drag an asset onto the canvas to create a node.
- Fast previews: small versions first, full size on demand, long lists rendered only where visible.
- Limits: 200 MB per account. Guest files are deleted after 24 hours.

---

## 11. Brand and home page

### 11.1 Brand

- Logo A refined into final files: symbol, wordmark, app icon, browser icon and link-preview image, each for dark and light.
- The current theme stays: near-black surfaces, Geist type, brand blue `#4A7BFF` and purple `#A855F7`. The strong gradient is kept for the logo wire and running state only, so it means something.
- All Krea names, layouts, model adverts and stock photos are removed.

### 11.2 Home page

1. **Live canvas.** Headline, prompt box and a small real editor. A request types itself, nodes appear, wires connect, posters show up. "Run it now, no login" uses saved results, so it is instant and free.
2. **Say it.** On scroll, a sentence turns into a workflow, step by step.
3. **Run it.** Wires light up in the real order, with the real time of each node.
4. **Change one thing.** One prompt changes, one node runs again, and the rest stay cached.
5. **Compare.** Three variants side by side, and one is picked.
6. **Share it.** The same workflow turns into a phone app, an API call and a tool inside Claude.
7. **Template wall** with real outputs. One click opens any of them.
8. **How it is built,** linking to `/engineering` and GitHub.
9. **Questions, final call to action, footer.**

Rules: no invented numbers, customers or quotes. The page is readable without JavaScript, respects reduced motion, and loads the editor code only when needed.

After login, the home screen is a prompt box, recent workflows and suggested templates.

---

## 12. Latency

Measured from your connection on 29 December 2026. The last column is a target, not a result.

| What | Today | Cause | Fix | Target |
|---|---|---|---|---|
| Any API call | 0.31 to 0.42 s | The server is in Virginia, about 250 ms away | Server and database in Singapore, about 80 ms away | Under 0.15 s |
| First run after a quiet period | 10.1 s | Cold start, plus a failing call to Trigger.dev | One engine, lighter start | Under 3 s |
| Running again with no changes | Same as any warm run (0.72 s for 2 nodes), and uses AI again | No cache | Fingerprint cache | Under 0.2 s |
| First words of an answer | Only when the whole run ends | No streaming | Stream text | Under 1 s |
| Opening a workflow | 0.3 to 1.5 s, plus page load | Page loads, then code, then data | Send data with the page, keep a local copy | Under 0.5 s |
| Status changes | Up to several seconds late | Three nested polling loops | One stream | Immediate |
| Page load after login | Waits for login service and a database write | User sync blocks every full load | Sync once, at sign-up | Removed |
| Public page code | 260 to 332 KB | Login and animation code on every page | Load per page | Under 130 KB |
| Large canvases | Each key press rewrites every node | One shared store | Separate document, view and run state | Smooth at 200 nodes |

Blur on every node card, animated shadows and glowing moving wires are also replaced with cheaper effects.

---

## 13. Staying at zero cost

| Service | Free allowance | Roughly buys | Protection |
|---|---|---|---|
| Cloudflare AI | 10,000 units a day | 95 to 173 images a day | Per-person daily limit, site-wide stop at 85% |
| Gemini | Free on several Flash models. Exact limits show only in your AI Studio account | Text, vision, speech, agent | Queue, backup model |
| Vercel Workflows | 50,000 events a month | About 1,600 runs of an 8-node workflow | Cached runs use none |
| Vercel Functions | 4 CPU-hours, 1 million calls a month | Normal traffic | Short limits on video work |
| Neon | 1 GB, 100 compute-hours, sleeps after 5 idle minutes | Many thousands of workflows | Old run details trimmed after 30 days, no files in the database |
| Cloudflare R2 | 10 GB, 1 million writes, free downloads | About 10,000 images of 1 MB | Site-wide stop at 8 GB |

**When a limit is reached,** the visitor sees a saved example result and a clear message offering to use their own key. The site never shows a broken page, and it never bills you by surprise.

**Two things to know**
- On Gemini's free tier, Google may use prompts to improve its products. That is from memory, so I will confirm the wording and show it in the privacy note.
- Vercel's free plan has traditionally been for non-commercial projects. I did not find the wording on the pages I read today, so check it before you charge anyone.

---

## 14. Security

- **Server downloads:** public addresses only, checked after every redirect, with size and time limits.
- **Provider keys:** encrypted, never sent back to the browser, deletable at any time.
- **Files:** real type checked on the server, size limits, private by default.
- **Limits:** stored in the database, so they hold across servers. Today's limit is per server and easy to bypass.
- **Every query is limited to its owner,** with automated tests that try to read another user's data.
- **API keys:** stored as hashes, limited in scope, revocable.
- **Account deletion and export** from settings.
- Dependency and secret scanning on every change.

---

## 15. Quality

| Kind | Covers |
|---|---|
| Unit tests | Every node, the checker, the cache, the edit commands |
| Random graph tests | Hundreds of generated graphs. Every node runs once, after its inputs, and Stop always stops |
| Browser tests | Guest run, build by hand, build by agent, refresh during a run, publish, remix |
| Template tests | All 12 run from start to finish |
| Agent tests | Section 6.6 |
| Speed limits | The build fails if page size or editor speed gets worse |

GitHub Actions runs these on every change, and every branch gets its own preview site. Traces record each run, AI call and cost, and feed the timeline users see.

---

## 16. Build phases

Each phase ends with something live that works, so you can stop after any of them. The old site stays up until phase 7.

| # | Phase | Finished when |
|---|---|---|
| 1 | **Foundation and brand.** New repo, logo files, theme, app shell, login with guest mode, database, uploads, CI | Live on `nodeloft.vercel.app`. A guest gets in with one click, an upload survives a reload, and link previews work on LinkedIn, X and Slack |
| 2 | **Engine.** Node definitions, checker, engine, cache, streaming, stop, and the six existing nodes | Three images reach one LLM. A failed node gives "partly failed". A refresh mid-run continues. Changing one node re-runs only what depends on it |
| 3 | **Editor.** New canvas, ports, settings panel, shortcuts, saving, timeline, **version history** | One drag is one undo. 200 nodes stay smooth. Edits survive going offline. Any version can be compared and restored |
| 4 | **Nodes, assets and tools.** Remaining nodes, asset library, Image, Edit, Enhance and Video pages, **compare variants** | A guest makes a real image for free. Video works with a key. The Enhancer decision is made from a tested prototype |
| 5 | **Agent.** Tools, preview, modes, repair, agent node, test set | Test targets met, or the real scores published with next steps |
| 6 | **Templates, publishing and gallery.** 12 templates, app pages, API, MCP, **public gallery** | Every template passes its test. A published workflow runs on a phone, by API and from Claude |
| 7 | **Home page and launch.** Live canvas, scroll story, `/engineering`, docs, security and accessibility pass | Lighthouse 95 or more. Repo public. Old address redirects to the new one |

**Effort.** I expect about 25,000 lines in total. That is roughly 30 to 60 minutes of my working time per phase and 5 to 6 hours overall, including tests and browser checks, plus your review time. It is a rough estimate based on code size. It is also a lot of usage, so one phase per sitting is sensible. No subagents are needed.

The repo starts private and becomes public in phase 7, so nobody sees a half-built project.

---

## 17. Risks

| Risk | Plan |
|---|---|
| Free limits run out on a busy day | Saved results, own keys, site-wide stop (section 13) |
| Browser upscaling is slow or looks poor | Prototype first. Otherwise it needs an own key |
| React Flow 13 is six weeks old | It sits behind our own canvas layer. Version 12 is the way back |
| FFmpeg makes the server bundle too large | Load it only for video steps. Otherwise extract frames in the browser |
| The agent builds poor workflows | Templates first, checker, preview, test set |
| Someone abuses guest mode | Daily limits per person and network, short file life, no public posting |
| Models keep being retired | Model names live in one file, and a weekly test calls each one |

---

## 18. What does not carry over

Old accounts and workflows stay in the old database. Workflows exported as JSON from the old editor can be imported. Nothing is deleted.

---

## 19. What I need from you

I will ask for these one at a time, in private input cards, when each is needed.

| For | What | Phase |
|---|---|---|
| Vercel | An access token from your **personal** account. This Mac's login only sees the LemonTea team, and a token avoids switching it | 1 |
| Neon | Confirm that the account this Mac is logged in to is the right one | 1 |
| Cloudflare | A free account and an API token. R2 storage may ask for a card; if you prefer not to add one, Neon's 5 GB storage is the backup | 1 |
| Login | Google and GitHub sign-in apps. I will give you the exact values to paste | 1 |
| Google AI | A key from AI Studio | 2 |

---

## 20. For your resume

Fill the brackets with measured numbers after launch. Do not use targets as results.

- Built Nodeloft, a node-based AI canvas where an agent turns a sentence into a working text, image and video workflow. [N] tested templates, [N] users.
- Designed a durable graph engine in TypeScript with dependency-based scheduling, resumable streaming and content-addressed caching, cutting repeat runs from 0.72 s to [X] s.
- Built an agent that edits graphs through typed commands with validation and self-repair, reaching [X]% valid workflows on a [N]-case test set.
- Shipped each workflow as an app, a REST API and an MCP tool, running entirely on free-tier infrastructure.

---

## 21. Sources

Checked on 29 December 2026.

- Models: [Gemini deprecations](https://aistudio.google.com/docs/deprecations), [Gemini pricing](https://aistudio.google.com/docs/pricing), [Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [FLUX.2 klein 4B](https://developers.cloudflare.com/changelog/post/2026-01-15-flux-2-klein-4b-workers-ai/), [fal.ai prices](https://www.teamday.ai/blog/fal-ai-pricing-2026)
- Engine: [Vercel Workflows limits](https://vercel.com/docs/workflows/pricing), [Workflow SDK streaming](https://workflow-sdk.dev/docs/foundations/streaming), [Workflow SDK and Trigger.dev](https://workflow-sdk.dev/docs/comparisons/workflow-sdk-vs-trigger-dev), [Trigger.dev's view](https://trigger.dev/vercel-workflows-vs-trigger-dev)
- Agent: [AI SDK 7](https://vercel.com/blog/ai-sdk-7), [MCP in Next.js](https://vercel.com/changelog/latest-mcp-spec-now-supported-in-mcp-handler)
- Canvas: [React Flow 13](https://xyflow.com/blog/react-flow-13-major-release), [migration guide](https://reactflow.dev/learn/troubleshooting/migrate-to-v13)
- Hosting: [Vercel limits](https://vercel.com/docs/limits), [Vercel Hobby plan](https://vercel.com/docs/plans/hobby), [Vercel Blob](https://vercel.com/docs/vercel-blob/usage-and-pricing), [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/), [Neon pricing](https://neon.com/pricing), [Neon regions](https://neon.com/docs/introduction/regions)
- Login: [Better Auth 1.7](https://better-auth.com/blog/1-7), [Clerk on Vercel](https://clerk.com/docs/guides/development/deployment/vercel)
- Name: [Nextflow trademark policy](https://github.com/nextflow-io/trademark)
- Similar products: [Krea Nodes](https://www.krea.ai/docs/user-guide/features/nodes), [Flora](https://flora.ai/articles/node-based-ai-tools), [Figma's overview](https://www.figma.com/resource-library/best-node-based-ai-platform/)
