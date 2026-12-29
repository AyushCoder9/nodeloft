import type { ReactNode } from "react";

/** Shows the few Markdown marks that models use: headings, lists, bold, italic, code and links. Never injects HTML. */
function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|(?<![\w*])\*[^*\s][^*\n]*\*(?![\w*]))/g).map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**") && p.length > 4) return <strong key={i} className="font-semibold">{p.slice(2, -2)}</strong>;
    if (p.startsWith("`") && p.endsWith("`") && p.length > 2) return <code key={i} className="rounded bg-raised px-1 font-mono text-[.9em]">{p.slice(1, -1)}</code>;
    const link = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(p);
    if (link) return <a key={i} href={link[2]} target="_blank" rel="noreferrer nofollow" className="text-brand-text underline underline-offset-2">{link[1]}</a>;
    if (p.startsWith("*") && p.endsWith("*") && p.length > 2) return <em key={i}>{p.slice(1, -1)}</em>;
    return p;
  });
}
export function RichText({ text }: { text: string }) {
  return <>{text.replace(/\r/g, "").split("\n").map((l, i) => {
    const head = /^\s*#{1,6}\s+(.*)$/.exec(l), item = /^(\s*)(?:[-*•]|(\d+[.)]))\s+(.*)$/.exec(l);
    if (!l.trim()) return <span key={i} className="block h-[.6em]" />;
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) return <span key={i} className="my-2 block border-t" />;
    if (head) return <span key={i} className="mt-1 block font-semibold">{inline(head[1]!)}</span>;
    if (item) return <span key={i} className="flex gap-2" style={{ paddingLeft: `${Math.min(4, item[1]!.length / 2)}em` }}><span className="shrink-0 text-faint">{item[2] ?? "•"}</span><span className="min-w-0">{inline(item[3]!)}</span></span>;
    return <span key={i} className="block">{inline(l)}</span>;
  })}</>;
}
