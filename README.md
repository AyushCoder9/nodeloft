<div align="center">

<a href="https://nodeloft.vercel.app/watch"><img src="docs/media/tour.webp" alt="A sentence turns into a workflow of connected nodes. Click to watch the full tour." width="100%"></a>

# Nodeloft

**Describe it. Watch it get built.**

Nodeloft turns a sentence into a working AI workflow for text, images, audio and video,<br>on a canvas you can see, change and share.

[**▶ Watch the tour (1:53)**](https://nodeloft.vercel.app/watch) &nbsp;·&nbsp; [**Try it, no account needed**](https://nodeloft.vercel.app) &nbsp;·&nbsp; [How it's built](https://nodeloft.vercel.app/engineering) &nbsp;·&nbsp; [Docs](https://nodeloft.vercel.app/docs)

[![CI](https://github.com/AyushCoder9/nodeloft/actions/workflows/ci.yml/badge.svg)](https://github.com/AyushCoder9/nodeloft/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-3565ee)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178c6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)

</div>

## What it does

Ask for *"a short story about a cat who keeps a lighthouse, three painted scenes, and a voice to read it aloud"*. An agent picks the nodes, wires them together, checks its own work and shows you a preview. You accept it, press Run, and get the story, the pictures and the recording.

![The agent's preview: new nodes are dashed until you accept them](docs/media/agent.webp)

Then change your mind. Ask for watercolour, and **only the painting runs again**. The story, the scene list and the narration are reused.

![The Runs panel after the change: three results reused, one node ran](docs/media/reuse.webp)

## Features

| | |
|---|---|
| **An agent that edits like a person** | It uses the same small edits you do, through the same checks. Plan mode shows a preview, Ask only answers, Auto builds and runs. |
| **A canvas that helps** | 26 kinds of nodes with ports coloured by type. Drop a wire on empty space to see only what fits. Undo, copy and paste, offline edits, tidy layout. |
| **Runs that waste nothing** | Each node starts when its own inputs are ready. Unchanged work is reused. Close the tab and the run carries on. |
| **Compare and go back** | Run one node on up to four models or prompts side by side and keep the winner. Every version can be previewed and restored. |
| **Publish once, use it anywhere** | One workflow becomes an app page, an API and a tool inside Claude. Share it by link or in the public gallery. |
| **A good start** | 12 templates that open with finished results, quick tools to create, edit and enlarge images, and a library for every file. |

<table>
<tr>
<td width="50%"><img src="docs/media/wire.webp" alt="Dropping a wire on empty space lists only the nodes that fit"><br><sub>Drop a wire, see only the nodes that fit</sub></td>
<td width="50%"><img src="docs/media/compare.webp" alt="Two image models compared side by side"><br><sub>Compare two models and keep the winner</sub></td>
</tr>
<tr>
<td><img src="docs/media/app.webp" alt="A published workflow as a simple app page"><br><sub>A published workflow is an app anyone can open</sub></td>
<td><img src="docs/media/gallery.webp" alt="The public gallery"><br><sub>Share it in the gallery for others to remix</sub></td>
</tr>
</table>

## How it works

```mermaid
flowchart LR
  you([You]) --> canvas[Canvas]
  you --> agent[Agent]
  agent -- typed edits --> check{Checker}
  canvas -- typed edits --> check
  check --> graph[(Workflow)]
  graph --> engine[Engine]
  app([App page]) --> engine
  api([API]) --> engine
  mcp([Claude, MCP]) --> engine
  engine <--> cache[(Saved results)]
  engine --> models[AI models]
  engine -. live updates .-> canvas
```

- **One definition per node.** Ports, the settings form, validation, the agent's knowledge, the docs and the MCP schema all come from [`src/nodes/defs.ts`](src/nodes/defs.ts).
- **No waiting for strangers.** The [scheduler](src/engine/schedule.ts) starts a node when its own inputs are ready, never when a whole level is. It is a pure function, so the same code runs in unit tests and in a [durable workflow](src/server/engine/workflow.ts).
- **Results are stored by content.** The key is a hash of a node's settings and inputs. If every result is already known, the engine never starts.
- **The agent repairs itself.** Its edits go through the same checker as yours. Mistakes come back to it as readable messages, and it fixes them before you see a preview. See [`src/agent`](src/agent).
- **Free models fail, so there is a plan B.** A model that goes quiet is replaced by the next one, from a different company, within seconds.

The longer version, with the trade-offs, is on [How it's built](https://nodeloft.vercel.app/engineering). The original plan and what changed is in [`docs/PLAN.md`](docs/PLAN.md).

## Measured, not claimed

| Check | Result |
|---|---|
| Agent, 30 requests on free models | 27 gave the right workflow. The other 3 hit overloaded providers ([test set](scripts/eval-agent.ts), 30 December 2026) |
| Automated tests | 48 unit, 12 engine and 17 browser tests, including 700 random graphs, a refresh in the middle of a run, offline edits and access between accounts |
| Live site | 7 more tests that run against production with real models |
| Lighthouse, home page | 100 for performance, accessibility, best practices and SEO |

## Use it from code

Publish a workflow, create a key in Settings, then call it:

```bash
curl -X POST https://nodeloft.vercel.app/api/v1/apps/YOUR_APP \
  -H "Authorization: Bearer nl_your_key" \
  -H "Content-Type: application/json" \
  -d '{ "inputs": { "Brief": "A calm ceramic mug" } }'

curl "https://nodeloft.vercel.app/api/v1/runs/RUN_ID?wait=60" -H "Authorization: Bearer nl_your_key"
```

Or give all your published workflows to Claude Code as tools:

```bash
claude mcp add --transport http nodeloft https://nodeloft.vercel.app/api/mcp \
  --header "Authorization: Bearer nl_your_key"
```

## Run it yourself

You need Node.js 22 or newer. No accounts or keys are needed to look around.

```bash
git clone https://github.com/AyushCoder9/nodeloft.git
cd nodeloft
npm install
cp .env.example .env     # AI_MODE=test gives clearly labelled test output
npm run dev              # http://localhost:3100
```

A small database and a file folder are created in `.data`. For real models, remove `AI_MODE` and add `GOOGLE_AI_API_KEY`, `CF_ACCOUNT_ID` and `CF_API_TOKEN`. The other settings in [`.env.example`](.env.example) are only for production.

| Command | What it does |
|---|---|
| `npm run check` | Types, lint, unit tests and engine tests |
| `npm run build && npm run test:e2e` | Browser tests |
| `npm run eval:agent` | Scores the agent |
| `npm run models:check` | Calls every free model once |
| `npm run templates:build` | Runs every template and saves its results |

## Find your way around

```
src/nodes      what each node is, and the code that runs it
src/engine     graph, checker, scheduler, edits, layout (no framework imports)
src/agent      the agent that builds workflows
src/editor     canvas and panels
src/server     database, login, storage, limits, AI providers, runs
src/site       home page, tools, gallery, app pages
src/templates  12 templates with real results
src/app        pages and API routes
tests          unit, engine, browser and live tests
```

**Built with** Next.js, React Flow, Workflow SDK, AI SDK, Better Auth, Drizzle on Neon Postgres, Cloudflare R2 and Workers AI. It runs entirely on free plans.

## Good to know

- Free use has a daily limit per person, and reused results never count. Add your own Google, Anthropic or OpenAI key for more.
- Generating video needs your own Google key, because no free option exists.
- Enhance enlarges and sharpens an image. It does not invent detail.
- MCP uses a key, which works in Claude Code. The Claude website needs OAuth, which is not built yet.

## Licence and credits

Code: [MIT](LICENSE). The tour was made with [brag](https://github.com/latent-spaces/brag) and [HyperFrames](https://github.com/heygen-com/hyperframes), with narration by the open model Qwen3-TTS. Its music is "Happy Beats / Business Moves Vol. 12" by Sascha Ende ([ende.app](https://ende.app)), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), shortened and mixed under the voice.
