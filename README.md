# Nodeloft

**[nodeloft.vercel.app](https://nodeloft.vercel.app)** · [How it's built](https://nodeloft.vercel.app/engineering) · [Docs](https://nodeloft.vercel.app/docs)

**Describe it. Watch it get built.** Nodeloft turns a sentence into a working AI workflow for text, images and video, on a canvas you can see and change. Publish a workflow once and use it as an app, an API or a tool inside Claude.

## What is interesting here

- **One definition per node.** Ports, settings form, validation, the agent's knowledge, docs and MCP schema all come from [`src/nodes/defs.ts`](src/nodes/defs.ts).
- **A dependency-driven engine.** A node starts when its own inputs are ready, never when a whole level is. The scheduler is a [pure function](src/engine/schedule.ts), so the same code runs in unit tests and in a [durable workflow](src/server/engine/workflow.ts).
- **Content-addressed results.** Work is keyed by settings and input content. Unchanged nodes are reused, and a fully known run never starts the engine.
- **An agent that edits like a person.** It sends small typed edits through the same checker people use, repairs its own mistakes and shows a preview. See [`src/agent`](src/agent) and its [test set](scripts/eval-agent.ts): 27 of 30 requests gave the right workflow on free models, and the other 3 hit overloaded providers (30 December 2026).
- **Tested where it matters.** Hundreds of random graphs, a real database and engine, and browser journeys including refresh in the middle of a run, offline edits and access between accounts.

## Run it

```bash
npm install
cp .env.example .env     # AI_MODE=test gives labelled test output, no keys needed
npm run dev              # http://localhost:3100
```

A small database and a file folder are created in `.data`. Add `GOOGLE_AI_API_KEY`, `CF_ACCOUNT_ID` and `CF_API_TOKEN` and remove `AI_MODE` to use real models.

| Command | What it does |
|---|---|
| `npm run check` | Types, lint, unit tests and engine tests |
| `npm run build && npm run test:e2e` | Browser tests |
| `npm run templates:build` | Runs every template and saves its results |
| `npm run eval:agent` | Scores the agent |
| `npm run models:check` | Calls every free model once |

## Layout

```
src/engine     graph, checker, scheduler, commands, layout (no framework imports)
src/nodes      node definitions, and the code that runs them
src/agent      the workflow-building agent
src/editor     canvas and panels
src/server     database, login, storage, limits, AI providers, runs
src/app        pages and API routes
```

## Stack

Next.js, React Flow, Workflow SDK, AI SDK, Better Auth, Drizzle on Neon, Cloudflare R2 and Workers AI. MIT licence.
