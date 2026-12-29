"use client";
import { useCallback, useRef, useState } from "react";
import type { NodeOutcome, NodeStatus, RunEvent, RunStatus } from "@/engine/types";
import type { RunView } from "@/server/runs";
import { api, ensureSession, readLines, showError } from "./client";

export interface RunState { id: string; status: RunStatus | "idle" | "starting"; nodes: Record<string, NodeStatus>; results: Record<string, NodeOutcome>; live: Record<string, string>; titles: Record<string, string> }
const IDLE: RunState = { id: "", status: "idle", nodes: {}, results: {}, live: {}, titles: {} };

/** Starts a run and follows it live. Used by tool pages and published apps. */
export function useRun(first?: Record<string, NodeOutcome>) {
  const [s, set] = useState<RunState>({ ...IDLE, results: first ?? {} }), token = useRef(0);
  const start = useCallback(async (url: string, body: unknown) => {
    const t = ++token.current, on = () => t === token.current;
    set((x) => ({ ...x, status: "starting", live: {}, nodes: {} }));
    try {
      await ensureSession();
      const r = await api<RunView>(url, { body });
      if (!on()) return;
      set({ id: r.id, status: r.status, results: r.results, live: {}, nodes: Object.fromEntries(r.nodes.map((n) => [n.id, r.results[n.id]?.status ?? "queued"])), titles: Object.fromEntries(r.nodes.map((n) => [n.id, n.title])) });
      let ended = Boolean(r.endedAt), seen = 0;
      for (let tries = 0; !ended && tries < 8 && on(); tries++) {
        try {
          for await (const e of readLines<RunEvent>(await fetch(`/api/runs/${r.id}/stream?from=${seen}`))) {
            if (!on()) return;
            seen++; tries = 0;
            if (e.type === "delta") set((x) => ({ ...x, live: { ...x.live, [e.node]: (x.live[e.node] ?? "") + e.text } }));
            else if (e.type === "node") set((x) => ({ ...x, status: e.status === "waiting" ? "waiting" : x.status === "waiting" ? "running" : x.status, nodes: { ...x.nodes, [e.node]: e.status }, ...(e.outcome && { results: { ...x.results, [e.node]: e.outcome } }) }));
            else if (e.status !== "waiting") { set((x) => ({ ...x, status: e.status })); ended = true; }
          }
        } catch { /* reconnect below */ }
        if (!ended) { const now = await api<RunView>(`/api/runs/${r.id}`).catch(() => null); if (now?.endedAt) { set((x) => ({ ...x, status: now.status, results: now.results })); ended = true; } else await new Promise((ok) => setTimeout(ok, 400 * 2 ** tries)); }
      }
    } catch (e) { if (on()) { set((x) => ({ ...x, status: "idle" })); showError(e); } }
  }, []);
  const stop = useCallback(async () => { token.current++; if (s.id) await api(`/api/runs/${s.id}`, { method: "DELETE" }).catch(showError); set((x) => ({ ...x, status: "cancelled" })); }, [s.id]);
  const approve = useCallback((node: string, ok: boolean) => api(`/api/runs/${s.id}`, { body: { approve: node, ok } }).catch(showError), [s.id]);
  return { ...s, busy: ["starting", "running", "waiting"].includes(s.status), start, stop, approve };
}
