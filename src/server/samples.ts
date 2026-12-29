import { readFile } from "node:fs/promises";
import path from "node:path";

/** Files that ship with the site for templates, kept in `public/templates/files`. */
export const isSample = (id: string) => /^tpl_[a-z0-9-]+\.(webp|mp4|wav|mp3|jpg)$/.test(id);
const MIME: Record<string, string> = { webp: "image/webp", jpg: "image/jpeg", mp4: "video/mp4", wav: "audio/wav", mp3: "audio/mpeg" };
export const samplePath = (id: string) => `/templates/files/${id.slice(4)}`;
export const sampleMime = (id: string) => MIME[id.split(".").pop()!]!;
export const sampleBytes = (id: string) => readFile(path.join(process.cwd(), "public", "templates", "files", id.slice(4)));
