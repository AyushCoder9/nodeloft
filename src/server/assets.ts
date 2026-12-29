import { and, eq, inArray, isNotNull, lt, sql } from "drizzle-orm";
import sharp from "sharp";
import type { Value } from "@/engine/types";
import { newId } from "@/lib/id";
import { getDb, schema } from "./db";
import { hashOf, Problem } from "./problem";
import type { Payer } from "./limits";
import { isSample, sampleBytes, sampleMime } from "./samples";
import { storage } from "./storage";

export const KINDS = {
  image: { max: 20_000_000, types: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"] },
  video: { max: 100_000_000, types: ["video/mp4", "video/quicktime", "video/webm"] },
  audio: { max: 25_000_000, types: ["audio/mpeg", "audio/mp4", "audio/wav", "audio/x-wav", "audio/webm", "audio/ogg", "audio/x-m4a", "audio/aac", "audio/flac"] },
} as const;
export type Kind = keyof typeof KINDS;
const ACCOUNT_LIMIT = 200_000_000, SITE_LIMIT = 8_000_000_000, GUEST_LIFE = 24 * 60 * 60 * 1000;

export const kindOf = (mime: string) => (Object.keys(KINDS) as Kind[]).find((k) => (KINDS[k].types as readonly string[]).includes(mime.split(";")[0]!));

/** Looks at the first bytes. The type a browser claims is never trusted. */
export function sniff(b: Uint8Array): Kind | null {
  const s = Buffer.from(b.subarray(0, 16)), ascii = s.toString("latin1");
  if (s[0] === 0xff && s[1] === 0xd8) return "image";
  if (ascii.startsWith("\x89PNG") || ascii.startsWith("GIF8") || (ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP")) return "image";
  if (ascii.slice(4, 8) === "ftyp") return /avif|avis|heic/.test(ascii.slice(8, 12)) ? "image" : /M4A|M4B/.test(ascii.slice(8, 12)) ? "audio" : "video";
  if (s.readUInt32BE(0) === 0x1a45dfa3) return "video";
  if (ascii.startsWith("ID3") || ascii.startsWith("OggS") || ascii.startsWith("fLaC") || (ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WAVE") || (s[0] === 0xff && (s[1]! & 0xe0) === 0xe0)) return "audio";
  return null;
}

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/mp4": "m4a", "audio/ogg": "ogg", "audio/flac": "flac" };

export async function checkRoom(who: Payer, bytes: number) {
  const db = await getDb(), a = schema.asset;
  const [mine] = await db.select({ n: sql<number>`coalesce(sum(${a.bytes}),0)::float8` }).from(a).where(eq(a.ownerId, who.id));
  if ((mine?.n ?? 0) + bytes > ACCOUNT_LIMIT) throw new Problem(413, "Your 200 MB of storage is full.", "Delete files you no longer need in Assets.");
  const [all] = await db.select({ n: sql<number>`coalesce(sum(${a.bytes}),0)::float8` }).from(a);
  if ((all?.n ?? 0) + bytes > SITE_LIMIT) throw new Problem(507, "Nodeloft's free storage is full right now.", "Please try again later.");
}

async function describe(kind: Kind, bytes: Buffer, id: string) {
  if (kind !== "image") return { width: null, height: null, thumbKey: null };
  const meta = await sharp(bytes, { limitInputPixels: 60_000_000 }).metadata().catch(() => { throw new Problem(422, "This image is damaged or not supported."); });
  const turned = (meta.orientation ?? 1) >= 5, thumb = await sharp(bytes, { limitInputPixels: 60_000_000 }).rotate().resize(640, 640, { fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
  const thumbKey = `t/${id}.webp`;
  await storage.put(thumbKey, thumb, "image/webp");
  return { width: (turned ? meta.height : meta.width) ?? null, height: (turned ? meta.width : meta.height) ?? null, thumbKey };
}

export type AssetRow = typeof schema.asset.$inferSelect;
export const toValue = (a: AssetRow): Value => ({ t: a.kind, asset: a.id, hash: a.hash, ...(a.width && { w: a.width }), ...(a.height && { h: a.height }), ...(a.seconds && { sec: a.seconds }) });

/** Saves something a node made and returns it as a value for the wire. */
export async function saveResult(who: Payer, bytes: Buffer, mime: string, info: { name: string; madeWith?: AssetRow["madeWith"]; seconds?: number }): Promise<Value> {
  const kind = kindOf(mime);
  if (!kind) throw new Error(`Unexpected result type ${mime}`);
  await checkRoom(who, bytes.length);
  const id = newId(16), ext = EXT[mime] ?? "bin", fileKey = `a/${id}.${ext}`;
  const [, extra] = await Promise.all([storage.put(fileKey, bytes, mime), describe(kind, bytes, id)]);
  const db = await getDb(), [row] = await db.insert(schema.asset).values({
    id, ownerId: who.id, kind, name: `${info.name}.${ext}`, mime, bytes: bytes.length, hash: hashOf(bytes), fileKey, ...extra, seconds: info.seconds ? Math.round(info.seconds) : null,
    source: "run", madeWith: info.madeWith, ready: true, expiresAt: who.guest ? new Date(Date.now() + GUEST_LIFE) : null,
  }).returning();
  return toValue(row!);
}

/** Step 1 of an upload: reserve a place and get an address to send the file to. */
export async function startUpload(who: Payer, file: { name: string; mime: string; size: number }) {
  const mime = file.mime.split(";")[0]!, kind = kindOf(mime);
  if (!kind) throw new Problem(415, `${file.name} is not a supported file.`, "Use JPG, PNG, WebP, GIF, AVIF, MP4, MOV, WebM, MP3, WAV, M4A, OGG or FLAC.");
  if (file.size > KINDS[kind].max) throw new Problem(413, `${file.name} is too large. The limit for ${kind} files is ${KINDS[kind].max / 1_000_000} MB.`);
  await checkRoom(who, file.size);
  const id = newId(16), fileKey = `a/${id}.${EXT[mime] ?? "bin"}`, up = await storage.uploadUrl(fileKey, mime), db = await getDb();
  await db.insert(schema.asset).values({ id, ownerId: who.id, kind, name: file.name.slice(0, 200), mime, bytes: file.size, hash: id, fileKey, source: "upload", ready: false, expiresAt: new Date(Date.now() + 60 * 60 * 1000) });
  return { id, ...up };
}

/** Step 2: read what arrived, verify it, and make a preview. */
export async function finishUpload(who: Payer, id: string): Promise<AssetRow> {
  const db = await getDb(), a = schema.asset, [row] = await db.select().from(a).where(and(eq(a.id, id), eq(a.ownerId, who.id))).limit(1);
  if (!row) throw new Problem(404, "This upload was not found.");
  if (row.ready) return row;
  const drop = async (p: Problem) => { await Promise.all([storage.remove([row.fileKey]), db.delete(a).where(eq(a.id, id))]); return p; };
  const size = await storage.size(row.fileKey);
  if (size === null) throw new Problem(409, "The file has not arrived yet.");
  if (size > KINDS[row.kind].max) throw await drop(new Problem(413, "This file is larger than allowed."));
  const bytes = await storage.get(row.fileKey);
  if (sniff(bytes) !== row.kind) throw await drop(new Problem(415, `${row.name} does not look like a real ${row.kind} file.`));
  const hash = hashOf(bytes);
  const [twin] = await db.select().from(a).where(and(eq(a.ownerId, who.id), eq(a.hash, hash), eq(a.ready, true))).limit(1);
  if (twin) { await drop(new Problem(409, "duplicate")); return twin; }
  const extra = await describe(row.kind, bytes, id).catch(async (e) => { throw e instanceof Problem ? await drop(e) : e; });
  const [done] = await db.update(a).set({ ...extra, hash, bytes: size, ready: true, expiresAt: who.guest ? new Date(Date.now() + GUEST_LIFE) : null }).where(eq(a.id, id)).returning();
  return done!;
}

export async function mayRead(id: string, userId?: string): Promise<AssetRow | null> {
  const db = await getDb(), [row] = await db.select().from(schema.asset).where(eq(schema.asset.id, id)).limit(1);
  return row && row.ready && (row.public || row.ownerId === userId) ? row : null;
}

/** The bytes behind a value, after checking that this person may use them. */
export async function bytesOf(v: Value, userId: string): Promise<{ bytes: Buffer; row: Pick<AssetRow, "mime"> }> {
  if (!("asset" in v)) throw new Error("not a file");
  if (isSample(v.asset)) return { bytes: await sampleBytes(v.asset), row: { mime: sampleMime(v.asset) } };
  const row = await mayRead(v.asset, userId);
  if (!row) throw new Problem(404, "A file used here no longer exists.", "Guest files are kept for 24 hours. Upload it again or run the node that made it.");
  return { bytes: await storage.get(row.fileKey), row };
}

export async function removeAssets(ids: string[], ownerId: string) {
  if (!ids.length) return;
  const db = await getDb(), gone = await db.delete(schema.asset).where(and(inArray(schema.asset.id, ids), eq(schema.asset.ownerId, ownerId))).returning();
  await storage.remove(gone.flatMap((g) => [g.fileKey, ...(g.thumbKey ? [g.thumbKey] : [])]));
}

export async function sweepExpired() {
  const db = await getDb(), a = schema.asset, old = await db.select({ id: a.id, f: a.fileKey, t: a.thumbKey }).from(a).where(and(isNotNull(a.expiresAt), lt(a.expiresAt, new Date()), eq(a.public, false))).limit(300);
  if (old.length) { await storage.remove(old.flatMap((o) => [o.f, ...(o.t ? [o.t] : [])])); await db.delete(a).where(inArray(a.id, old.map((o) => o.id))); }
  return old.length;
}
