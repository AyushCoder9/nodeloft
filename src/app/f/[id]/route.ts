import { Readable } from "node:stream";
import { mayRead } from "@/server/assets";
import { route } from "@/server/http";
import { Problem } from "@/server/problem";
import { isSample, samplePath } from "@/server/samples";
import { storage } from "@/server/storage";

/** Every file is served from here: checks access, then sends the browser to a short-lived link. `?s=t` is the small version. */
export const GET = route<{ id: string }>(async ({ req, me, params }) => {
  const url = new URL(req.url);
  if (isSample(params.id)) return new Response(null, { status: 307, headers: { location: samplePath(params.id), "cache-control": "public, max-age=86400" } });
  const a = await mayRead(params.id, me?.id);
  if (!a) throw new Problem(404, "This file was not found.");
  const small = url.searchParams.get("s") === "t" && a.thumbKey, key = small ? a.thumbKey! : a.fileKey, mime = small ? "image/webp" : a.mime, link = await storage.link(key);
  if (link) return new Response(null, { status: 307, headers: { location: link, "cache-control": "private, max-age=3000" } });
  const size = (await storage.size(key)) ?? 0, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? ""), start = m?.[1] ? Number(m[1]) : 0, end = m?.[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return new Response(Readable.toWeb(storage.stream(key, m ? { start, end } : undefined)) as ReadableStream, { status: m ? 206 : 200, headers: { "content-type": mime, "content-length": String(m ? end - start + 1 : size), "accept-ranges": "bytes", ...(m && { "content-range": `bytes ${start}-${end}/${size}` }), "cache-control": "private, max-age=3000", "content-security-policy": "default-src 'none'; sandbox" } });
}, { open: true });
