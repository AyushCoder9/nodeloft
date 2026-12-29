/** The graph document and run types. Pure data: no React, no server imports. */

export const PORT_TYPES = ["text", "image", "video", "audio", "data"] as const;
export type PortType = (typeof PORT_TYPES)[number];

/** One value on a wire. Media is always a reference to a stored asset, never bytes. */
export type Value =
  | { t: "text"; text: string }
  | { t: "data"; json: unknown }
  | { t: "image" | "video" | "audio"; asset: string; hash: string; w?: number; h?: number; sec?: number };

/** Every port carries a list. One item is the normal case; more items fan out. */
export type PortValues = Record<string, Value[]>;

export interface PortDef {
  id: string;
  label: string;
  type: PortType;
  required?: boolean;
  /** Takes every wired value as one ordered list instead of running once per item. */
  multiple?: boolean;
}

export type ParamDef =
  | { id: string; label: string; kind: "text" | "textarea" | "code"; default: string; placeholder?: string; help?: string; max?: number }
  | { id: string; label: string; kind: "number" | "slider"; default: number; min: number; max: number; step?: number; unit?: string; help?: string }
  | { id: string; label: string; kind: "select"; default: string; options: { value: string; label: string }[]; help?: string }
  | { id: string; label: string; kind: "model"; default: string; family: "text" | "image" | "video"; help?: string }
  | { id: string; label: string; kind: "toggle"; default: boolean; help?: string }
  | { id: string; label: string; kind: "asset"; default: null; media: "image" | "video" | "audio"; help?: string }
  | { id: string; label: string; kind: "workflow"; default: null; help?: string };

export type NodeCategory = "input" | "ai" | "media" | "logic" | "canvas";

export interface NodeDef {
  type: string;
  /** Bump when behaviour changes. It is part of the cache fingerprint. */
  version: number;
  title: string;
  description: string;
  category: NodeCategory;
  icon: string;
  inputs: PortDef[];
  outputs: PortDef[];
  params: ParamDef[];
  /** instant: computed in place, never queued. quota: uses a free allowance. key: needs the user's own key. */
  cost: "instant" | "free" | "quota" | "key";
  /** Notes and frames. Never part of a run. */
  decorative?: boolean;
  /** Extra words for search. */
  keywords?: string;
}

export interface GraphNode {
  id: string;
  type: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  title?: string;
  params: Record<string, unknown>;
  /** Changes when the user asks for a new result on purpose. */
  roll?: number;
  /** Shown as an input (or output) of the published app. */
  exposed?: boolean;
}

export interface GraphEdge {
  id: string;
  from: string;
  fromPort: string;
  to: string;
  toPort: string;
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export type NodeStatus = "queued" | "running" | "waiting" | "done" | "cached" | "failed" | "skipped" | "cancelled";
export type RunStatus = "running" | "waiting" | "done" | "partial" | "failed" | "cancelled";

export interface NodeOutcome {
  status: Exclude<NodeStatus, "queued" | "running" | "waiting">;
  outputs: PortValues;
  error?: string;
  /** What the person can do about the error. */
  hint?: string;
  ms?: number;
  startedAt?: number;
  tokens?: number;
  model?: string;
  key?: string;
}

export type RunEvent =
  | { type: "node"; node: string; status: NodeStatus; outcome?: NodeOutcome; at: number }
  | { type: "delta"; node: string; item: number; text: string }
  | { type: "run"; status: RunStatus; at: number };

export const EMPTY_GRAPH: Graph = { nodes: [], edges: [] };
