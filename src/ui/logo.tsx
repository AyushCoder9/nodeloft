/** The wired N: two posts joined by a canvas wire, with a port at each end. */
export function Mark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <defs><linearGradient id="nl-wire" x1="16" y1="20" x2="48" y2="44" gradientUnits="userSpaceOnUse"><stop stopColor="#4A7BFF" /><stop offset="1" stopColor="#A855F7" /></linearGradient></defs>
      <path d="M16 51V20M48 44V13" stroke="currentColor" strokeWidth="10" strokeLinecap="round" />
      <path d="M16 20C40 20 24 44 48 44" stroke="url(#nl-wire)" strokeWidth="10" strokeLinecap="round" />
      <circle cx="16" cy="20" r="3.2" fill="#fff" /><circle cx="48" cy="44" r="3.2" fill="#fff" />
    </svg>
  );
}
export const Logo = ({ size = 24 }: { size?: number }) => (
  <span className="inline-flex items-center gap-2 font-semibold tracking-[-0.045em]" style={{ fontSize: size * 0.82 }}><Mark size={size} />nodeloft</span>
);
