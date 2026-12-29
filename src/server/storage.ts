import { createReadStream } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { AwsClient } from "aws4fetch";
import { env } from "./env";
import { Problem } from "./problem";

/** Cloudflare R2 in production, a folder on disk locally. Files are private; links are signed and short-lived. */
const dir = path.resolve(process.env.LOCAL_DATA_DIR ?? ".data", "files");
const local = (key: string) => {
  const p = path.resolve(dir, key);
  if (!p.startsWith(dir + path.sep)) throw new Problem(400, "Invalid file name.");
  return p;
};
const r2 = env.r2 && { client: new AwsClient({ accessKeyId: env.r2.key, secretAccessKey: env.r2.secret, service: "s3", region: "auto" }), base: `https://${env.r2.account}.r2.cloudflarestorage.com/${env.r2.bucket}` };
if (env.onVercel && !r2) console.warn("File storage is not configured: uploads and generated media will fail.");
const needStore = () => { if (env.onVercel && !r2) throw new Problem(503, "File storage is not set up yet."); };

async function ok(res: Response, what: string) {
  if (!res.ok) { console.error("storage", what, res.status, (await res.text()).slice(0, 300)); throw new Problem(502, "File storage did not respond. Please try again."); }
  return res;
}
const sign = async (key: string, method: "GET" | "PUT", seconds: number, headers?: Record<string, string>) =>
  (await r2!.client.sign(`${r2!.base}/${key}?X-Amz-Expires=${seconds}`, { method, headers, aws: { signQuery: true, allHeaders: true } })).url;

export const storage = {
  isLocal: !r2,
  async put(key: string, bytes: Uint8Array, mime: string) {
    needStore();
    if (r2) {
      // A signed address and plain bytes: going through a Request object would stream the body without a length, which R2 refuses.
      const headers = { "content-type": mime, "cache-control": "private, max-age=31536000, immutable" };
      await ok(await fetch(await sign(key, "PUT", 300, headers), { method: "PUT", headers, body: new Uint8Array(bytes), cache: "no-store" }), "put");
      return;
    }
    await mkdir(path.dirname(local(key)), { recursive: true });
    await writeFile(local(key), bytes);
  },
  async get(key: string): Promise<Buffer> {
    if (r2) return Buffer.from(await (await ok(await r2.client.fetch(`${r2.base}/${key}`), "get")).arrayBuffer());
    return readFile(local(key)).catch(() => { throw new Problem(404, "This file no longer exists."); });
  },
  async size(key: string): Promise<number | null> {
    if (r2) { const res = await r2.client.fetch(`${r2.base}/${key}`, { method: "HEAD" }); return res.ok ? Number(res.headers.get("content-length")) : null; }
    return stat(local(key)).then((s) => s.size, () => null);
  },
  async remove(keys: string[]) {
    await Promise.all(keys.map((k) => (r2 ? r2.client.fetch(`${r2.base}/${k}`, { method: "DELETE" }) : rm(local(k), { force: true }))));
  },
  /** An address the browser can upload to directly, so large files never pass through our server. */
  async uploadUrl(key: string, mime: string): Promise<{ url: string; headers: Record<string, string> }> {
    needStore();
    return r2 ? { url: await sign(key, "PUT", 600, { "content-type": mime }), headers: { "content-type": mime } } : { url: `/api/assets/local/${key}`, headers: { "content-type": mime } };
  },
  /** A link that works for one hour. Null locally, where the file is streamed instead. */
  link: async (key: string) => (r2 ? sign(key, "GET", 3600) : null),
  stream: (key: string, range?: { start: number; end: number }) => createReadStream(local(key), range),
};
