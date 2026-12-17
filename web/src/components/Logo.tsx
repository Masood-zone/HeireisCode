// The halo H (logo concept A, "Line wings"): navy bars, gold halo and wings. Below 32 px the wings
// are dropped, as the brief asks.
export function LogoMark({ size = 28, title }: { size?: number; title?: string }) {
  const wings = size >= 32;
  return (
    <svg width={size} height={size} viewBox="36 14 56 94" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <path d="M64 18Q65.3 24.7 71 26Q65.3 27.3 64 34Q62.7 27.3 57 26Q62.7 24.7 64 18Z" className="fill-gold" />
      {wings && (
        <g fill="none" strokeWidth="6.5" strokeLinecap="round" className="stroke-gold">
          <path d="M50 33.8A23 8.5 0 0 0 47.5 46.4" />
          <path d="M78 33.8A23 8.5 0 0 1 80.5 46.4" />
        </g>
      )}
      <g className="fill-text">
        <rect x="41.25" y="53" width="11.75" height="50" rx="3" />
        <rect x="75" y="53" width="11.75" height="50" rx="3" />
        <rect x="52" y="71.75" width="24" height="10.75" />
      </g>
    </svg>
  );
}

/** "Hieries" navy + "Code" gold. */
export function Wordmark({ size = 28 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2 select-none">
      <LogoMark size={size} />
      <span className="font-display text-[19px] font-semibold tracking-tight">
        <span className="text-text">Hieries</span><span className="text-gold-text">Code</span>
      </span>
    </span>
  );
}
