import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { Problem } from "@/server/problem";

const exec = promisify(execFile);
const FFMPEG = path.join(process.cwd(), "node_modules/ffmpeg-static", process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg");

/** "12.5" is seconds, "1:05" is minutes and seconds, "50%" is a share of the length. */
export function momentOf(at: string, length: number): number {
  const pct = /^(\d+(?:\.\d+)?)\s*%$/.exec(at), clock = /^(\d+):(\d{1,2}(?:\.\d+)?)$/.exec(at), n = pct ? (Number(pct[1]) / 100) * length : clock ? Number(clock[1]) * 60 + Number(clock[2]) : Number(at);
  if (!Number.isFinite(n) || n < 0) throw new Problem(422, `"${at.slice(0, 20)}" is not a moment in the video.`, "Write seconds (12.5), minutes (1:05) or a share (50%).");
  return Math.min(n, Math.max(0, length - 0.05));
}

export async function extractFrames(video: Buffer, mime: string, count: number, at: string): Promise<Buffer[]> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "nl-")), file = path.join(dir, mime === "video/webm" ? "in.webm" : "in.mp4");
  // Only local files, so a crafted video cannot make FFmpeg open other addresses.
  const safe = ["-hide_banner", "-nostdin", "-protocol_whitelist", "file"];
  try {
    await writeFile(file, video);
    const info = await exec(FFMPEG, [...safe, "-i", file], { timeout: 15_000 }).then((r) => r.stderr, (e: { stderr?: string }) => e.stderr ?? "");
    const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(info);
    if (!d || !/Video:/.test(info)) throw new Problem(422, "This video could not be read.", "Try exporting it as MP4.");
    const length = Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]), n = Math.max(1, Math.min(8, Math.round(count)));
    const moments = n === 1 ? [momentOf(at || "50%", length)] : Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * length);
    return await Promise.all(moments.map(async (t, i) => {
      const out = path.join(dir, `f${i}.jpg`);
      await exec(FFMPEG, [...safe, "-ss", t.toFixed(3), "-i", file, "-frames:v", "1", "-vf", "scale='min(1920,iw)':-2", "-q:v", "3", "-y", out], { timeout: 40_000 });
      return readFile(out);
    }));
  } catch (e) { if (e instanceof Problem) throw e; console.error("frames", e); throw new Problem(422, "Frames could not be taken from this video.", "Try a shorter clip or export it as MP4."); }
  finally { await rm(dir, { recursive: true, force: true }); }
}
