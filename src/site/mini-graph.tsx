import type { Graph, NodeOutcome, PortType } from "@/engine/types";
import { getDef, isMedia, portsOf } from "@/nodes/defs";
import { NodeIcon } from "@/ui/parts";

const W = 300, H = 150;
/** A small, still drawing of a real workflow. Used on template and gallery cards. */
export function MiniGraph({ graph, results = {}, className }: { graph: Graph; results?: Record<string, NodeOutcome>; className?: string }) {
  const nodes = graph.nodes.filter((n) => !getDef(n.type)?.decorative);
  if (!nodes.length) return <div className={className} />;
  const x0 = Math.min(...nodes.map((n) => n.x)), y0 = Math.min(...nodes.map((n) => n.y)), w = Math.max(...nodes.map((n) => n.x)) - x0 + W, h = Math.max(...nodes.map((n) => n.y)) - y0 + H, at = new Map(nodes.map((n) => [n.id, n])), pad = 60;
  return (
    <svg viewBox={`${x0 - pad} ${y0 - pad} ${w + pad * 2} ${h + pad * 2}`} className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {graph.edges.map((e) => { const a = at.get(e.from), b = at.get(e.to); if (!a || !b) return null; const t: PortType = portsOf(a).outputs.find((p) => p.id === e.fromPort)?.type ?? "data", x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x, y2 = b.y + H / 2, m = Math.max(60, (x2 - x1) / 2); return <path key={e.id} d={`M${x1} ${y1}C${x1 + m} ${y1} ${x2 - m} ${y2} ${x2} ${y2}`} fill="none" stroke={`var(--t-${t})`} strokeWidth={7} opacity={0.75} />; })}
      {nodes.map((n) => { const v = Object.values(results[n.id]?.outputs ?? {}).flat().find((x) => x.t === "image") ?? (n.params.asset as { t?: string; asset?: string } | null), pic = v && "asset" in v && v.asset && (v as { t?: string }).t === "image" ? (v.asset.startsWith("tpl_") ? `/templates/files/${v.asset.slice(4)}` : `/f/${v.asset}?s=t`) : null; return (
        <g key={n.id}><rect x={n.x} y={n.y} width={W} height={H} rx={22} fill="var(--raised)" stroke="var(--line-strong)" strokeWidth={4} />
          {pic ? <><clipPath id={`c-${n.id}`}><rect x={n.x + 6} y={n.y + 6} width={W - 12} height={H - 12} rx={17} /></clipPath><image href={pic} x={n.x + 6} y={n.y + 6} width={W - 12} height={H - 12} preserveAspectRatio="xMidYMid slice" clipPath={`url(#c-${n.id})`} /></> : <><svg x={n.x + 28} y={n.y + H / 2 - 28} width={56} height={56} color="var(--dim)"><NodeIcon name={getDef(n.type)?.icon ?? ""} className="size-14" /></svg><rect x={n.x + 108} y={n.y + H / 2 - 18} width={150} height={12} rx={6} fill="var(--line-strong)" /><rect x={n.x + 108} y={n.y + H / 2 + 8} width={100} height={12} rx={6} fill="var(--line)" /></>}
        </g>); })}
    </svg>
  );
}
export const coverOf = (results: Record<string, NodeOutcome>, graph: Graph) => { const out = graph.nodes.filter((n) => n.type === "output").flatMap((n) => results[n.id]?.outputs.image ?? []).find(isMedia); return out && isMedia(out) ? out.asset : null; };
