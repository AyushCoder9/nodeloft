import { describe, expect, it } from "vitest";
import { AgentSession, catalogue } from "@/agent/session";
import { EMPTY_GRAPH } from "@/engine/types";
import { checkGraph } from "@/engine/graph";
import { NODE_DEFS } from "@/nodes/defs";
import { findTemplates, TEMPLATES } from "@/templates";
import { templateResults } from "@/templates/results";

const session = () => new AgentSession(EMPTY_GRAPH, {}, []);
describe("agent edits", () => {
  it("fills in ports, converts settings and reports what was wrong", () => {
    const s = session(), r = s.edit([
      { do: "add", id: "t", type: "input.text", settings: [{ name: "text", value: "hi" }], asInput: true }, { do: "add", id: "p", type: "ai.image", settings: [{ name: "Shape", value: "16:9" }] },
      { do: "connect", from: "t", to: "p" }, { do: "add", id: "x", type: "ai.magic" }, { do: "set", id: "p", settings: [{ name: "colour", value: "red" }] }, { do: "connect", from: "p", to: "t" }]);
    expect(r.applied).toBe(4); expect(r.problems).toHaveLength(3); expect(r.problems[1]).toMatch(/has no setting "colour".*prompt/);
    expect(s.graph.edges[0]).toMatchObject({ fromPort: "text", toPort: "prompt" }); expect(s.graph.nodes[1]!.params.ratio).toBe("16:9");
  });
  it("understands small naming slips instead of bouncing them back", () => {
    const s = session(), r = s.edit([
      { do: "add", id: "v", type: "input.audio", settings: [{ name: "asInput", value: "true" }] }, { do: "add", id: "t", type: "ai.transcribe", settings: [{ name: "audio", value: "v" }] }, { do: "add", id: "a", type: "ai.text", settings: [{ name: "prompt", value: "Sum up" }] }, { do: "add", id: "out", type: "output" },
      { do: "connect", from: "v", fromPort: "out", to: "t" }, { do: "connect", from: "t", fromPort: "transcript", to: "a", toPort: "context[]" }, { do: "connect", from: "a", fromPort: "out", to: "out", toPort: "result" }, { do: "add", id: "out", type: "output", title: "Notes" }]);
    expect(r.problems).toEqual([]); expect(s.graph.nodes).toHaveLength(4); expect(s.graph.nodes[0]!.exposed).toBe(true);
    expect(s.graph.edges.map((e) => `${e.fromPort}>${e.toPort}`)).toEqual(["audio>audio", "text>context", "text>text"]);
  });
  it("still refuses a wire between types that cannot fit", () => { const s = session(), r = s.edit([{ do: "add", id: "i", type: "input.image" }, { do: "add", id: "sp", type: "ai.speech" }, { do: "connect", from: "i", to: "sp" }]); expect(r.problems).toHaveLength(1); expect(s.graph.edges).toHaveLength(0); });
  it("never keeps a model that does not exist", () => {
    const s = session(); s.edit([{ do: "add", id: "a", type: "ai.text", settings: [{ name: "prompt", value: "x" }, { name: "model", value: "gpt-4" }] }, { do: "add", id: "b", type: "ai.text", settings: [{ name: "prompt", value: "x" }, { name: "model", value: "Claude Opus 5.5" }] }]);
    expect(s.graph.nodes.map((n) => n.params.model)).toEqual(["auto", "claude-opus-5-5"]);
    expect(checkGraph({ nodes: [{ ...s.graph.nodes[0]!, params: { prompt: "x", model: "gpt-4" } }], edges: [] })[0]).toMatchObject({ code: "bad_param" });
  });
  it("keeps numbers inside their limits", () => { const s = session(); s.edit([{ do: "add", id: "l", type: "ai.list", settings: [{ name: "count", value: "50" }, { name: "prompt", value: "x" }] }]); expect(s.graph.nodes[0]!.params.count).toBe(8); });
  it("never moves or changes what was already there", () => { const g = TEMPLATES[0]!.graph, s = new AgentSession(g, {}, []); s.edit([{ do: "add", id: "extra", type: "ai.text", settings: [{ name: "prompt", value: "x" }] }, { do: "connect", from: "brief", to: "extra" }]); expect(s.graph.nodes.slice(0, g.nodes.length)).toEqual(g.nodes); expect(s.newIds).toEqual(["extra"]); });
  it("describes the node list in under 8,000 characters", () => { expect(catalogue().length).toBeLessThan(8000); });
});
describe("templates", () => {
  it.each(TEMPLATES.map((t) => [t.id, t] as const))("%s is valid and has a saved result for every node", (id, t) => {
    expect(checkGraph(t.graph).filter((i) => i.level === "error")).toEqual([]);
    expect(t.graph.nodes.filter((n) => !["done", "cached"].includes(templateResults(id)[n.id]?.status ?? "")).map((n) => n.id)).toEqual([]);
  });
  it("finds the right one from a sentence", () => { expect(findTemplates("three ad posters from a product photo")[0]!.id).toBe("ad-posters"); expect(findTemplates("notes and actions from a recording")[0]!.id).toBe("meeting-notes"); expect(findTemplates("a storyboard from my script")[0]!.id).toBe("storyboard"); });
});
it("node types and settings are unique", () => { expect(new Set(NODE_DEFS.map((d) => d.type)).size).toBe(NODE_DEFS.length); for (const d of NODE_DEFS) expect(new Set(d.params.map((p) => p.id)).size).toBe(d.params.length); });
