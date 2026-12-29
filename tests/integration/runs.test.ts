import { eq } from "drizzle-orm";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { applyAll, type Command } from "@/engine/commands";
import { EMPTY_GRAPH, type Graph, type RunEvent } from "@/engine/types";
import { INSTANT } from "@/nodes/run/instant";
import { NODE_DEFS } from "@/nodes/defs";
import { RUNNERS } from "@/nodes/run";
import { bytesOf, mayRead, saveResult } from "@/server/assets";
import { getDb, schema } from "@/server/db";
import { open, seal } from "@/server/keys";
import { spend } from "@/server/limits";
import { answerApproval, findRun, startRun, stopRun, streamRun } from "@/server/runs";

const who = { id: "u1", guest: false }, other = { id: "u2", guest: true, net: "n1" };
const g = (...c: Command[]): Graph => applyAll(EMPTY_GRAPH, c);
const text = (id: string, t: string): Command => ({ do: "add", id, type: "input.text", params: { text: t } });
const wire = (from: string, fromPort: string, to: string, toPort: string): Command => ({ do: "connect", from, fromPort, to, toPort });
const ended = async (id: string, owner = who.id) => { for (let i = 0; i < 300; i++) { const r = await findRun(id, owner); if (r.endedAt) return r; await new Promise((x) => setTimeout(x, 60)); } throw new Error("run did not end"); };
const picture = async (color: string) => saveResult(who, await sharp({ create: { width: 600, height: 400, channels: 3, background: color } }).jpeg().toBuffer(), "image/jpeg", { name: color });

beforeAll(async () => {
  const db = await getDb();
  await db.insert(schema.user).values([{ id: "u1", name: "One", email: "1@x" }, { id: "u2", name: "Two", email: "2@x", isAnonymous: true }]).onConflictDoNothing();
});

it("every node that can run has code to run it", () => {
  expect(NODE_DEFS.filter((d) => !d.decorative && !RUNNERS[d.type] && !INSTANT[d.type] && !["logic.approval", "logic.workflow"].includes(d.type)).map((d) => d.type)).toEqual([]);
});

describe("runs", () => {
  it("runs a chain, streams text, and answers a repeat from the cache", async () => {
    const graph = g(text("t", "rain"), { do: "add", id: "a", type: "ai.text", params: { prompt: "Write about" } }, wire("t", "text", "a", "context"), { do: "add", id: "o", type: "output" }, wire("a", "text", "o", "text"));
    const r = await startRun({ who, graph, source: "editor" });
    expect(r.results.t!.status).toBe("done");
    const body = await (await streamRun(await findRun(r.id, who.id), 0, new AbortController().signal)).text(), events = body.split("\n").filter(Boolean).map((l) => JSON.parse(l) as RunEvent);
    expect(events.filter((e) => e.type === "delta").length).toBeGreaterThan(1);
    expect(events.at(-1)).toMatchObject({ type: "run", status: "done" });
    const row = await ended(r.id);
    expect(row.results.o!.outputs.text![0]).toMatchObject({ t: "text", text: expect.stringContaining("rain") });
    const t0 = Date.now(), again = await startRun({ who, graph, source: "editor" });
    expect(again.status).toBe("done"); expect(again.results.a!.status).toBe("cached"); expect(Date.now() - t0).toBeLessThan(200);
  });

  it("re-runs only what a change affects", async () => {
    const make = (b: string) => g(text("x", "one"), text("y", b), { do: "add", id: "a", type: "ai.text", params: { prompt: "A" } }, { do: "add", id: "b", type: "ai.text", params: { prompt: "B" } }, wire("x", "text", "a", "context"), wire("y", "text", "b", "context"));
    await ended((await startRun({ who, graph: make("two"), source: "editor" })).id);
    const r = await ended((await startRun({ who, graph: make("three"), source: "editor" })).id);
    expect([r.results.a!.status, r.results.b!.status]).toEqual(["cached", "done"]);
  });

  it("sends all wired images to the model", async () => {
    const [p, q, s] = await Promise.all(["red", "green", "blue"].map(picture)), add = (id: string, v: unknown): Command => ({ do: "add", id, type: "input.image", params: { asset: v } });
    const r = await ended((await startRun({ who, source: "editor", graph: g(add("p", p), add("q", q), add("s", s), { do: "add", id: "a", type: "ai.text", params: { prompt: "Describe" } }, ...["p", "q", "s"].map((i) => wire(i, "image", "a", "images"))) })).id);
    expect(r.results.a!.outputs.text![0]).toMatchObject({ text: expect.stringContaining("3 images") });
  });

  it("runs once per list item and edits real pixels", async () => {
    const photo = await picture("navy");
    const r = await ended((await startRun({ who, source: "editor", graph: g(text("t", "Alpha\nBeta\nGamma"), { do: "add", id: "s", type: "logic.split" }, { do: "add", id: "p", type: "input.image", params: { asset: photo } },
      { do: "add", id: "c", type: "image.crop", params: { x: 0, y: 0, width: 50, height: 50 } }, { do: "add", id: "w", type: "image.text" }, wire("t", "text", "s", "text"), wire("p", "image", "c", "image"), wire("c", "image", "w", "image"), wire("s", "items", "w", "text")) })).id);
    expect(r.results.c!.outputs.image![0]).toMatchObject({ w: 300, h: 200 });
    expect(r.status, JSON.stringify(r.results.w)).toBe("done");
    expect(r.results.w!.outputs.image).toHaveLength(3);
    const { bytes } = await bytesOf(r.results.w!.outputs.image![0]!, who.id), st = await sharp(bytes).stats();
    expect(st.channels[0]!.max).toBeGreaterThan(200); // White letters are really there.
  });

  it("reports a failure honestly and keeps the other branch", async () => {
    const r = await ended((await startRun({ who, source: "editor", graph: g({ do: "add", id: "bad", type: "ai.text", params: { prompt: "FAIL" } }, { do: "add", id: "after", type: "ai.text" }, wire("bad", "text", "after", "prompt"), { do: "add", id: "good", type: "ai.text", params: { prompt: "fine" } }) })).id);
    expect(r.status).toBe("partial");
    expect([r.results.bad!.status, r.results.after!.status, r.results.good!.status]).toEqual(["failed", "skipped", "done"]);
    expect(r.results.bad!.error).toBeTruthy();
  });

  it("waits for approval, then continues or stops", async () => {
    const graph = (n: string) => g({ do: "add", id: "a", type: "ai.text", params: { prompt: n } }, { do: "add", id: "ok", type: "logic.approval" }, { do: "add", id: "z", type: "ai.text" }, wire("a", "text", "ok", "text"), wire("ok", "text", "z", "prompt"));
    for (const yes of [true, false]) {
      const r = await startRun({ who, source: "editor", graph: graph(`approve ${yes}`) });
      for (let i = 0; (await findRun(r.id, who.id)).status !== "waiting"; i++) { if (i > 100) throw new Error("never waited"); await new Promise((x) => setTimeout(x, 50)); }
      await answerApproval(await findRun(r.id, who.id), "ok", yes);
      const end = await ended(r.id);
      expect(end.results.z!.status).toBe(yes ? "done" : "skipped"); expect(end.status).toBe("done");
    }
  });

  it("stops when asked", async () => {
    const r = await startRun({ who, source: "editor", graph: g({ do: "add", id: "a", type: "ai.text", params: { prompt: "stop me" } }, { do: "add", id: "ok", type: "logic.approval" }, wire("a", "text", "ok", "text")) });
    await stopRun(await findRun(r.id, who.id));
    const row = await findRun(r.id, who.id);
    expect(row.status).toBe("cancelled"); expect(row.endedAt).toBeTruthy();
  });
});

describe("safety", () => {
  it("keeps files and runs private to their owner", async () => {
    const v = (await picture("teal")) as { asset: string };
    expect(await mayRead(v.asset, who.id)).toBeTruthy(); expect(await mayRead(v.asset, other.id)).toBeNull(); expect(await mayRead(v.asset)).toBeNull();
    const r = await startRun({ who: other, source: "editor", graph: g({ do: "add", id: "i", type: "input.image", params: { asset: { ...v, t: "image" } } }, { do: "add", id: "c", type: "image.crop" }, wire("i", "image", "c", "image")) });
    expect((await ended(r.id, other.id)).results.c!.status).toBe("failed");
    await expect(findRun(r.id, who.id)).rejects.toThrow(/not found/);
  });
  it("never goes over a daily limit, even with parallel requests", async () => {
    const tries = await Promise.allSettled(Array.from({ length: 20 }, () => spend({ id: "u3", guest: true }, "image")));
    expect(tries.filter((t) => t.status === "fulfilled")).toHaveLength(6);
  });
  it("encrypts provider keys and ties them to one account", () => {
    const s = seal("secret-key", "u1");
    expect(s).not.toContain("secret"); expect(open(s, "u1")).toBe("secret-key"); expect(() => open(s, "u2")).toThrow();
  });
  it("stores what a run made with its history", async () => {
    const db = await getDb(), [a] = await db.select().from(schema.asset).where(eq(schema.asset.ownerId, who.id)).limit(1);
    expect(a!.thumbKey).toBeTruthy();
  });
});
