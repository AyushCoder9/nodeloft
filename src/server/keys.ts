import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "./db";
import { env } from "./env";

export const PROVIDERS = ["google", "anthropic", "openai"] as const;
export type Provider = (typeof PROVIDERS)[number];

const master = () => { if (!env.encryptionKey) throw new Error("ENCRYPTION_KEY is not set."); return createHash("sha256").update(env.encryptionKey).digest(); };

/** AES-256-GCM. The owner id is bound in, so a stored key is useless on another account. */
export function seal(plain: string, owner: string): string {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", master(), iv);
  c.setAAD(Buffer.from(owner));
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}
export function open(sealed: string, owner: string): string {
  const b = Buffer.from(sealed, "base64"), d = createDecipheriv("aes-256-gcm", master(), b.subarray(0, 12));
  d.setAAD(Buffer.from(owner)); d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}

export async function ownKey(owner: string, provider: Provider): Promise<string | null> {
  const db = await getDb(), [row] = await db.select().from(schema.providerKey).where(and(eq(schema.providerKey.ownerId, owner), eq(schema.providerKey.provider, provider))).limit(1);
  return row ? open(row.sealed, owner) : null;
}
