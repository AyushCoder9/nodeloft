import { createHash } from "node:crypto";

/** An error that is safe and useful to show to the person. */
export class Problem extends Error {
  constructor(public status: number, message: string, public hint?: string, public extra?: Record<string, unknown>) { super(message); }
}
export const hashOf = (s: string | Uint8Array) => createHash("sha256").update(s).digest("hex");
