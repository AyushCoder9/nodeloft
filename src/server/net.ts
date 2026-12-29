import { lookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";
import { Problem } from "./problem";

/** Addresses that are not on the public internet. */
const blocked = new BlockList();
for (const [a, n] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) blocked.addSubnet(a, n, "ipv4");
for (const [a, n] of [["::", 128], ["::1", 128], ["64:ff9b::", 96], ["100::", 64], ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) blocked.addSubnet(a, n, "ipv6");

export function isPublicAddress(ip: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (mapped) return isPublicAddress(mapped);
  const kind = isIP(ip);
  if (kind === 6 && /^::ffff:/i.test(ip)) return false;
  return kind !== 0 && !blocked.check(ip, kind === 6 ? "ipv6" : "ipv4");
}

const refuse = () => new Problem(400, "Only public web addresses can be opened.");

/**
 * Downloads a public address. The check happens while connecting, on the address
 * actually used, so a name that changes its answer cannot get around it.
 */
export async function fetchPublic(address: string, { maxBytes = 5_000_000, timeout = 12_000, accept = "*/*" } = {}): Promise<{ body: Buffer; type: string; url: string }> {
  let url: URL;
  try { url = new URL(/^[a-z][a-z\d+.-]*:/i.test(address.trim()) ? address.trim() : `https://${address.trim()}`); } catch { throw new Problem(400, `"${address.slice(0, 80)}" is not a web address.`); }
  for (let hop = 0; hop < 5; hop++) {
    if (!/^https?:$/.test(url.protocol) || url.username || (url.port && !["80", "443"].includes(url.port))) throw refuse();
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (isIP(host) && !isPublicAddress(host)) throw refuse();
    const res = await new Promise<{ status: number; next?: string; body: Buffer; type: string }>((done, fail) => {
      const req = (url.protocol === "https:" ? https : http).get(url, {
        timeout, headers: { "user-agent": "Nodeloft/1.0 (page reader)", accept, "accept-encoding": "identity" },
        lookup: (name, options, cb) => lookup(name, { ...options, all: true }, (err, all) => {
          if (err) return cb(new Problem(400, `Could not find ${name}.`), "", 4);
          if (!all.length || all.some((a) => !isPublicAddress(a.address))) return cb(refuse(), "", 4);
          if ((options as { all?: boolean }).all) (cb as unknown as (e: null, a: typeof all) => void)(null, all); else cb(null, all[0]!.address, all[0]!.family);
        }),
      }, (r) => {
        const status = r.statusCode ?? 0, parts: Buffer[] = [];
        if (status >= 300 && status < 400 && r.headers.location) { r.destroy(); return done({ status, next: r.headers.location, body: Buffer.alloc(0), type: "" }); }
        let size = 0;
        r.on("data", (d: Buffer) => { size += d.length; if (size > maxBytes) { r.destroy(); fail(new Problem(413, "That page or file is too large.")); } else parts.push(d); });
        r.on("end", () => done({ status, body: Buffer.concat(parts), type: r.headers["content-type"] ?? "" }));
        r.on("error", fail);
      });
      const stop = setTimeout(() => req.destroy(new Problem(504, "That website took too long to answer.")), timeout);
      req.on("timeout", () => req.destroy(new Problem(504, "That website took too long to answer.")));
      req.on("error", (e) => fail(e instanceof Problem ? e : new Problem(502, `Could not open ${url.hostname}.`)));
      req.on("close", () => clearTimeout(stop));
    });
    if (res.next) { url = new URL(res.next, url); continue; }
    if (res.status >= 400 || res.status === 0) throw new Problem(502, `${url.hostname} answered with an error (${res.status}).`);
    return { body: res.body, type: res.type, url: url.href };
  }
  throw new Problem(502, "That address redirects too many times.");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "-", ndash: "-", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', hellip: "..." };

/** Readable text from a page: main content when marked, without menus, scripts and styles. */
export function pageText(html: string, max = 24_000): string {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "", clean = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|noscript|svg|nav|footer|header|aside|form|iframe|template)\b[\s\S]*?<\/\1>/gi, " ");
  const main = /<(article|main)\b[^>]*>([\s\S]*)<\/\1>/i.exec(clean)?.[2] ?? /<body[^>]*>([\s\S]*)<\/body>/i.exec(clean)?.[1] ?? clean;
  const text = `${title}\n\n${main}`.replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)[^>]*>/gi, "\n").replace(/<li[^>]*>/gi, "- ").replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff))).replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/[ \t\f\r]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return text.length > max ? `${text.slice(0, max)}\n[Shortened]` : text;
}

export async function readPage(address: string): Promise<string> {
  const { body, type } = await fetchPublic(address, { maxBytes: 3_000_000, accept: "text/html,text/plain;q=0.9" });
  if (!/text\/|json|xml/.test(type)) throw new Problem(415, "That address is a file, not a page with text.");
  const text = /html|xml/.test(type) ? pageText(body.toString("utf8")) : body.toString("utf8").slice(0, 24_000);
  if (text.length < 20) throw new Problem(422, "No readable text was found on that page.", "Pages that need JavaScript or a login cannot be read.");
  return text;
}
