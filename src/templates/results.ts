import type { NodeOutcome } from "@/engine/types";
import saved from "./results.json";

/** Saved results, made by `npm run templates:build`. A template opens finished and costs nothing. */
export const templateResults = (id: string): Record<string, NodeOutcome> => (saved.results as unknown as Record<string, Record<string, NodeOutcome>>)[id] ?? {};
/** "live" results come from real models. "test" ones are placeholders and must never be deployed. */
export const resultsKind = saved.kind as "live" | "test" | "none";
