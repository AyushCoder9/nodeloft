import { eq } from "drizzle-orm";
import { z } from "zod";
import { GraphError } from "@/engine/graph";
import { CommandError } from "@/engine/commands";
import { getMe, type Me } from "./auth";
import { getDb, schema } from "./db";
import { env } from "./env";
import { hashOf, Problem } from "./problem";

export const json = (body: unknown, status = 200, headers?: HeadersInit) => Response.json(body, { status, headers });

/** A short, salted fingerprint of the network a request comes from. The address itself is never stored. */
export const networkOf = (req: Request) => hashOf(`${env.authSecret}:${req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local"}`).slice(0, 20);

type Ctx<P> = { params: Promise<P> };

/** Wraps a route: finds the user, blocks cross-site writes, and turns errors into clear answers. */
export function route<P = Record<string, never>>(fn: (a: { req: Request; me: Me; params: P }) => Promise<Response>): (req: Request, ctx: Ctx<P>) => Promise<Response>;
export function route<P = Record<string, never>>(fn: (a: { req: Request; me: Me | null; params: P }) => Promise<Response>, o: { open: true }): (req: Request, ctx: Ctx<P>) => Promise<Response>;
export function route<P>(fn: (a: { req: Request; me: Me; params: P }) => Promise<Response>, o?: { open: true }) {
  return async (req: Request, ctx: Ctx<P>) => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") {
        const origin = req.headers.get("origin");
        if (origin && new URL(origin).host !== (req.headers.get("x-forwarded-host") ?? req.headers.get("host"))) throw new Problem(403, "This request came from another website.");
      }
      const me = await getMe();
      if (!me && !o?.open) throw new Problem(401, "Please start as a guest or sign in first.");
      return await fn({ req, me: me as Me, params: await ctx.params });
    } catch (e) { return asResponse(e); }
  };
}

export function asResponse(e: unknown): Response {
  if (e instanceof Problem) return json({ error: e.message, hint: e.hint, ...e.extra }, e.status);
  if (e instanceof GraphError) return json({ error: e.message, issues: e.issues }, 422);
  if (e instanceof CommandError) return json({ error: e.message }, 422);
  if (e instanceof z.ZodError) return json({ error: `Invalid request: ${e.issues[0]?.path.join(".") || "body"} ${e.issues[0]?.message}` }, 400);
  if (e instanceof SyntaxError) return json({ error: "The request body is not valid JSON." }, 400);
  console.error(e);
  return json({ error: "Something went wrong on our side. Please try again." }, 500);
}

/** For the public API and MCP: finds the owner of a Nodeloft key. */
export async function ownerOfKey(req: Request): Promise<Me> {
  const key = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!key?.startsWith("nl_")) throw new Problem(401, "Send your Nodeloft key as: Authorization: Bearer nl_…", "Create a key in Settings.");
  const db = await getDb(), [row] = await db.select().from(schema.apiKey).innerJoin(schema.user, eq(schema.user.id, schema.apiKey.ownerId)).where(eq(schema.apiKey.hash, hashOf(key))).limit(1);
  if (!row) throw new Problem(401, "This key does not exist or was deleted.");
  if (!row.api_key.usedAt || Date.now() - row.api_key.usedAt.getTime() > 60_000) await db.update(schema.apiKey).set({ usedAt: new Date() }).where(eq(schema.apiKey.id, row.api_key.id));
  return { id: row.user.id, name: row.user.name, email: row.user.email, guest: Boolean(row.user.isAnonymous) };
}
