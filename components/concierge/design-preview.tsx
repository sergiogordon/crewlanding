import { STONE_LABELS, describeDesign, type Design } from "@/lib/concierge/design";

/**
 * Instant sketch of the front bed, drawn from the design itself (no image model, no wait).
 * Shown only until the visitor adds a photo; it is never presented as their property.
 */
const MULCH_FILL = { hardwood: "#7a5230", cedar: "#a4552f", black: "#1d1b1a" } as const;
const MULCH_SPECK = { hardwood: "#5d3d22", cedar: "#7e3d1f", black: "#3a3735" } as const;
const SKY = { classic: "#cfe3ee", modern: "#dfe9ef", artist: "#f2dcc4" } as const;
const BLOOMS = ["#e9577b", "#f2b134", "#9a6fd1", "#ef7d3b", "#f4f1e8"];

// Fixed, pre-computed scatter so the picture is stable between renders.
const SCATTER = Array.from({ length: 40 }, (_, i) => ({
  x: 40 + ((i * 97 + 31) % 520),
  y: 262 + ((i * 53 + 11) % 52),
}));
const STONES = [{ x: 118, y: 292 }, { x: 262, y: 302 }, { x: 392, y: 288 }, { x: 498, y: 300 }];

export function DesignPreview({ design, className }: { design: Design; className?: string }) {
  const bloomCount = [0, 10, 22, 40][design.color];
  const stoneR = [5, 9, 15, 24][design.stones - 1];
  const stoneCount = design.stones === 4 ? 3 : 4;
  const modern = design.style === "modern";
  const artist = design.style === "artist";

  return (
    <figure className={className}>
      <svg viewBox="0 0 600 380" role="img" aria-label={`Illustration of the front bed: ${describeDesign(design)}`} className="block h-auto w-full rounded-xl bg-muted">
        <rect width="600" height="380" fill={SKY[design.style]} className="motion-safe:transition-colors motion-safe:duration-500" />
        {/* house */}
        <rect x="70" y="90" width="460" height="120" fill={modern ? "#e8e6e1" : "#d9c9a8"} />
        <polygon points="50,92 300,26 550,92" fill={modern ? "#4b5360" : "#7d4a3a"} />
        {[130, 250, 400].map((x) => <rect key={x} x={x} y="120" width="64" height="48" fill="#8fb0c4" stroke="#fff" strokeWidth="4" />)}
        <rect x="300" y="132" width="56" height="78" fill={artist ? "#2f6f73" : "#5b3b2a"} />
        {/* lawn and bed */}
        <rect y="210" width="600" height="170" fill="#7fae5b" />
        <path d={modern ? "M0 250 H600 V380 H0Z" : "M0 262 Q150 238 300 252 T600 246 V380 H0Z"} fill={MULCH_FILL[design.mulch]} className="motion-safe:transition-colors motion-safe:duration-500" />
        {SCATTER.slice(0, 26).map((p, i) => <circle key={i} cx={p.x} cy={p.y + 14} r="2.2" fill={MULCH_SPECK[design.mulch]} opacity=".7" />)}
        {/* edging */}
        {modern
          ? <rect x="0" y="248" width="600" height="4" fill="#9aa3ad" />
          : <path d="M0 262 Q150 238 300 252 T600 246" fill="none" stroke="#c9c2b0" strokeWidth="7" strokeLinecap="round" strokeDasharray="22 4" />}
        {/* modern grasses and lights */}
        {modern && [90, 210, 340, 470].map((x) => (
          <g key={x} stroke="#9bb864" strokeWidth="3" strokeLinecap="round">
            <path d={`M${x} 290 q-14 -40 -22 -52M${x} 290 q-2 -46 0 -60M${x} 290 q14 -40 24 -50`} fill="none" />
          </g>
        ))}
        {modern && [150, 300, 450].map((x) => <g key={x}><rect x={x} y="268" width="4" height="22" fill="#444" /><circle cx={x + 2} cy="266" r="5" fill="#ffd966" /></g>)}
        {/* border plants */}
        {[0, 1, 2, 3, 4, 5, 6].map((i) => {
          const x = 60 + i * 80;
          return design.planting === "hedge"
            ? <ellipse key={i} cx={x} cy="264" rx="40" ry="26" fill="#2f6b3a" stroke="#255a30" strokeWidth="2" />
            : (
              <g key={i}>
                <ellipse cx={x} cy="266" rx="32" ry="24" fill="#3f7d3f" />
                {[[-14, -8], [6, -14], [14, 2], [-4, 4], [-18, 8]].map(([dx, dy], j) => <circle key={j} cx={x + dx} cy={266 + dy} r="6.5" fill={j % 2 ? "#e0436a" : "#f06f8e"} />)}
              </g>
            );
        })}
        {/* seasonal color */}
        {SCATTER.slice(0, bloomCount).map((p, i) => <circle key={i} cx={p.x} cy={p.y + 22} r="4.2" fill={BLOOMS[i % BLOOMS.length]} />)}
        {/* stones */}
        {STONES.slice(0, stoneCount).map((s, i) => (
          <ellipse key={i} cx={s.x} cy={s.y + 20} rx={stoneR * 1.25} ry={stoneR} fill={i % 2 ? "#9b9a94" : "#b4b2aa"} stroke="#777" strokeWidth="1.5" className="motion-safe:transition-all motion-safe:duration-500" />
        ))}
        {/* artist accent */}
        {artist && (
          <g>
            <rect x="560" y="236" width="5" height="64" fill="#444" />
            <circle cx="562" cy="226" r="16" fill="none" stroke="#d1472f" strokeWidth="5" />
            <circle cx="562" cy="226" r="6" fill="#f2b134" />
            <rect x="24" y="250" width="4" height="50" fill="#444" />
            <polygon points="26,236 44,262 8,262" fill="#2f6f73" />
          </g>
        )}
      </svg>
      <figcaption className="mt-2 text-xs text-muted-foreground">
        Quick sketch from your choices ({STONE_LABELS[design.stones]}-scale stone), not your yard. Add a photo below to see the design on your own property.
      </figcaption>
    </figure>
  );
}
