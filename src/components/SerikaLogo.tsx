/**
 * Serika Game — studio brand mark.
 * Gaya faseta isometric (bahasa desain ala splash engine) dengan bentuk
 * prisma heksagon + notch chevron (bukan kubus) dan inlay chevron oranye.
 * SVG inline: tajam di segala ukuran, bisa diwarnai lewat props.
 */

interface SerikaMarkProps {
  size?: number;
  className?: string;
  /** Sembunyikan garis highlight halus (untuk ukuran ikon kecil). */
  simple?: boolean;
  idPrefix?: string;
}

export function SerikaMark({ size = 128, className, simple = false, idPrefix = 'sk' }: SerikaMarkProps) {
  const topId = `${idPrefix}-top`;
  const leftId = `${idPrefix}-left`;
  const rightId = `${idPrefix}-right`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="Serika Game"
    >
      <defs>
        <linearGradient id={topId} x1="64" y1="8" x2="64" y2="53" gradientUnits="userSpaceOnUse">
          <stop stopColor="#C6D2E8" />
          <stop offset="1" stopColor="#6E82A6" />
        </linearGradient>
        <linearGradient id={leftId} x1="16" y1="36" x2="64" y2="120" gradientUnits="userSpaceOnUse">
          <stop stopColor="#384763" />
          <stop offset="1" stopColor="#232E44" />
        </linearGradient>
        <linearGradient id={rightId} x1="112" y1="36" x2="64" y2="120" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1E2A3E" />
          <stop offset="1" stopColor="#121926" />
        </linearGradient>
      </defs>
      {/* sisi kiri / kanan prisma */}
      <path d="M16 36 L64 64 L64 120 L16 92 Z" fill={`url(#${leftId})`} />
      <path d="M112 36 L112 92 L64 120 L64 64 Z" fill={`url(#${rightId})`} />
      {/* facet depan di bawah chevron */}
      <path d="M44 53 L84 53 L64 64 Z" fill="#415273" />
      {/* notch V (bevel bayangan) */}
      <path d="M44 53 L64 43 L84 53 Z" fill="#2C3A55" />
      {/* muka atas dengan notch chevron */}
      <path d="M64 8 L112 36 L84 53 L64 43 L44 53 L16 36 Z" fill={`url(#${topId})`} />
      {/* inlay chevron oranye */}
      <path d="M44 53 L64 43 L84 53" stroke="#FF7A3D" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      {!simple && (
        <>
          <path d="M64 8 L112 36" stroke="rgba(255,255,255,0.30)" strokeWidth="1.5" />
          <path d="M64 8 L16 36" stroke="rgba(255,255,255,0.15)" strokeWidth="1.5" />
          <path d="M64 64 L64 120" stroke="rgba(255,255,255,0.10)" strokeWidth="1.5" />
        </>
      )}
    </svg>
  );
}

interface SerikaLockupProps {
  markSize?: number;
  className?: string;
}

/** Lockup penuh: mark + wordmark SERIKA / GAME. */
export function SerikaLockup({ markSize = 128, className }: SerikaLockupProps) {
  return (
    <div className={`flex flex-col items-center gap-5 ${className ?? ''}`}>
      <SerikaMark size={markSize} />
      <div className="text-center">
        <div
          className="font-display font-bold text-slate-50"
          style={{ fontSize: Math.round(markSize * 0.22), letterSpacing: '0.42em', paddingLeft: '0.42em' }}
        >
          SERIKA
        </div>
        <div
          className="font-display font-semibold text-amber-400"
          style={{ fontSize: Math.round(markSize * 0.085), letterSpacing: '0.68em', paddingLeft: '0.68em', marginTop: Math.round(markSize * 0.045) }}
        >
          GAME
        </div>
      </div>
    </div>
  );
}

/** Chip studio kecil (kredit brand di dashboard). */
export function SerikaCreditChip({ className }: { className?: string }) {
  return (
    <div
      className={`pointer-events-none flex items-center gap-2 rounded-full border border-white/10 bg-black/35 px-2.5 py-1 ${className ?? ''}`}
    >
      <SerikaMark size={16} simple idPrefix="sk-chip" />
      <span className="font-display text-[10px] font-semibold tracking-[0.28em] text-slate-300">
        SERIKA&nbsp;GAME
      </span>
    </div>
  );
}
