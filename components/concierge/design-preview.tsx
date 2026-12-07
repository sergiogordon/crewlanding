import { useId } from "react";
import { areaOf, describeDesign, edgeOf, STONE_LABELS, type Design } from "@/lib/concierge/design";

/**
 * The studio's drawing: a landscape architect's planting plan of the front bed, seen
 * from above and drawn from the design itself (no image model, no wait). Every choice
 * the homeowner makes changes the sheet: the bed line follows the style, the wash is
 * the mulch, and each numbered keynote matches a line of the estimate beside it.
 * It is a concept plan, never presented as a survey of the visitor's property.
 */

/** Which estimate line (1-based) each drawn element belongs to. */
export type Keynotes = Partial<Record<"mulch" | "edge" | "border" | "stone" | "color" | "grass" | "light" | "art", number>>;

const INK = "#24352a";
const PAPER = "#faf6ea";
const MULCH = {
  hardwood: { wash: "#b98f63", grain: "#7d5732" },
  cedar: { wash: "#cf8257", grain: "#974a26" },
  black: { wash: "#4a443f", grain: "#1d1a18" },
} as const;
const BLOOM = ["#e0607f", "#efb23a", "#8d68c8", "#ee8546", "#fffdf6"];

const W = 720;
const LEFT = 40;
const RIGHT = 680;
const WALL = 118; // the house's front wall; the bed starts here
const WALK = { x1: 342, x2: 378 };
const STYLE_NAME = { classic: "Classic", modern: "Modern", artist: "Artistic" } as const;

/** The bed's front edge, as a distance from the top of the sheet, for each style. */
function edgeAt(style: Design["style"], x: number) {
  if (style === "modern") return x < 196 || x > 524 ? 248 : 292;
  if (style === "artist") return 238 + 66 * Math.pow(Math.sin(((x - LEFT) / (RIGHT - LEFT)) * Math.PI), 0.75) + 9 * Math.sin(x / 34);
  return 272 + 17 * Math.sin((x - LEFT) / 101);
}

function edgePath(style: Design["style"]) {
  if (style === "modern") return `M${LEFT} 248 H196 V292 H524 V248 H${RIGHT}`;
  let d = "";
  for (let x = LEFT; x <= RIGHT; x += 8) d += `${x === LEFT ? "M" : "L"}${x} ${edgeAt(style, x).toFixed(1)}`;
  return d;
}

// Small deterministic "random" so the sheet is identical on the server and in the browser.
const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

function rock(cx: number, cy: number, r: number, seed: number) {
  const n = 7;
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + rnd(seed + i) * 0.5;
    const rr = r * (0.78 + rnd(seed * 3 + i) * 0.36);
    return `${(cx + Math.cos(a) * rr * 1.18).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`;
  }).join(" ");
}

const BORDER_X = [78, 150, 222, 294, 426, 498, 570, 642];
const DRIFTS = [[128, 168], [470, 176], [248, 192], [596, 166], [186, 224], [540, 220]] as const;
const STONE_SPOTS = [[300, 196], [420, 204], [98, 208], [626, 206]] as const;
// Boulders are large, so they get their own spots clear of the border planting.
const BOULDER_SPOTS = [[296, 198], [424, 206], [648, 178]] as const;

function Note({ n, x, y, to }: { n?: number; x: number; y: number; to?: readonly [number, number] }) {
  if (!n) return null;
  return (
    <g className="plan-in">
      {to && <line x1={x} y1={y} x2={to[0]} y2={to[1]} stroke={INK} strokeWidth="0.9" />}
      {to && <circle cx={to[0]} cy={to[1]} r="1.8" fill={INK} />}
      <circle cx={x} cy={y} r="10" fill={PAPER} stroke={INK} strokeWidth="1.2" />
      <text x={x} y={y + 3.4} textAnchor="middle" fontSize="9.5" fontWeight="600" fill={INK} fontFamily="var(--font-geist-mono), ui-monospace, monospace">{String(n).padStart(2, "0")}</text>
    </g>
  );
}

export function DesignPreview({ design, keynotes = {}, className }: { design: Design; keynotes?: Keynotes; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const { style, mulch, planting, stones, color } = design;
  const f = (x: number) => edgeAt(style, x);
  const front = edgePath(style);
  const bed = `${front} L${RIGHT} ${WALL} L${LEFT} ${WALL} Z`;
  const modern = style === "modern";
  const artist = style === "artist";
  const tone = MULCH[mulch];
  const blooms = [0, 12, 22, 36][color];
  const mono = "var(--font-geist-mono), ui-monospace, monospace";
  const grass = mulch === "black" ? "#b5cf78" : "#5f7d2e";

  const flowers = Array.from({ length: blooms }, (_, k) => {
    const [cx, cy] = DRIFTS[k % DRIFTS.length];
    const ring = Math.floor(k / DRIFTS.length);
    const a = ring * 2.4 + (k % DRIFTS.length);
    const r = 7.5 * Math.sqrt(ring + 0.4);
    return { x: cx + Math.cos(a) * r * 1.3, y: cy + Math.sin(a) * r, c: BLOOM[(k + ring) % BLOOM.length] };
  });

  return (
    <figure className={className}>
      <svg viewBox={`0 0 ${W} 500`} role="img" aria-label={`Planting plan of the front bed, seen from above: ${describeDesign(design)}`} className="block h-auto w-full rounded-[10px]" style={{ background: PAPER }}>
        <defs>
          <pattern id={`${uid}-dots`} width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.7" fill="#cfc7b0" /></pattern>
          <pattern id={`${uid}-hatch`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke={INK} strokeWidth="0.8" opacity="0.4" /></pattern>
          <pattern id={`${uid}-grain`} width="22" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)">
            <path d="M2 4h6M12 9h7M5 13h5" stroke={tone.grain} strokeWidth="1" strokeLinecap="round" opacity="0.55" />
          </pattern>
          <pattern id={`${uid}-lawn`} width="18" height="14" patternUnits="userSpaceOnUse"><path d="M3 9v-3M10 5v-3M14 12v-3" stroke="#7d9a55" strokeWidth="0.8" strokeLinecap="round" opacity="0.55" /></pattern>
          <pattern id={`${uid}-gravel`} width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill={INK} opacity="0.55" /><circle cx="5.5" cy="5" r="0.8" fill={INK} opacity="0.4" /></pattern>
          {/* A slight wobble so the linework reads as drawn by hand, not plotted. */}
          <filter id={`${uid}-hand`} x="-2%" y="-2%" width="104%" height="104%">
            <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="2.4" />
          </filter>
          <clipPath id={`${uid}-bedclip`}><path d={bed} /></clipPath>
        </defs>

        <rect width={W} height="500" fill={`url(#${uid}-dots)`} />
        <rect x="12" y="12" width={W - 24} height="476" fill="none" stroke={INK} strokeWidth="1" opacity="0.55" />

        <g filter={`url(#${uid}-hand)`}>
          {/* lawn */}
          <rect x="24" y={WALL} width={W - 48} height={428 - WALL} fill="#e3ebc8" />
          <rect x="24" y={WALL} width={W - 48} height={428 - WALL} fill={`url(#${uid}-lawn)`} />

          {/* the bed: mulch wash, then its grain */}
          <g key={`bed-${style}-${mulch}`} className="plan-in">
            <path d={bed} fill={tone.wash} opacity={mulch === "black" ? 0.88 : 0.72} />
            <path d={bed} fill={`url(#${uid}-grain)`} />
          </g>

          {/* gravel reads as a stippled band along the walk; larger stone is drawn piece by piece */}
          <g key={`stone-${stones}-${style}`} className="plan-in">
            {stones === 1 && (
              <g clipPath={`url(#${uid}-bedclip)`}>
                {[WALK.x1 - 26, WALK.x2].map((x) => (
                  <g key={x}>
                    <rect x={x} y={WALL + 14} width="26" height="200" fill="#e9e4d4" stroke={INK} strokeWidth="0.9" strokeDasharray="3 3" />
                    <rect x={x} y={WALL + 14} width="26" height="200" fill={`url(#${uid}-gravel)`} />
                  </g>
                ))}
              </g>
            )}
            {stones > 1 && (stones === 4 ? BOULDER_SPOTS : STONE_SPOTS).map(([cx, cy], s) => {
              const count = stones === 2 ? 6 : stones === 3 ? 4 : 1;
              const r = stones === 2 ? 5.5 : stones === 3 ? 9.5 : 21;
              return Array.from({ length: count }, (_, i) => {
                const a = i * 2.4 + s;
                const d = count === 1 ? 0 : r * 1.25 * Math.sqrt(i + 0.3);
                const x = cx + Math.cos(a) * d * 1.3;
                const y = cy + Math.sin(a) * d;
                return (
                  <g key={`${s}-${i}`}>
                    <polygon points={rock(x, y, r, s * 10 + i)} fill="#d8d3c5" stroke={INK} strokeWidth="1.1" strokeLinejoin="round" />
                    {stones === 4 && <polygon points={rock(x - 2, y - 1, r * 0.5, s * 10 + i + 5)} fill="none" stroke={INK} strokeWidth="0.7" opacity="0.6" />}
                  </g>
                );
              });
            })}
          </g>

          {/* seasonal color, planted in drifts */}
          <g key={`color-${color}`} className="plan-in">
            {flowers.map((p, i) => (
              <g key={i}>
                <circle cx={p.x} cy={p.y} r="4.6" fill={p.c} stroke={INK} strokeWidth="0.7" />
                <circle cx={p.x} cy={p.y} r="1.1" fill={INK} opacity="0.7" />
              </g>
            ))}
          </g>

          {/* modern: a rhythm of ornamental grasses and low path lights */}
          {modern && (
            <g className="plan-in">
              {[112, 188, 264, 456, 532, 608].map((x, g) => (
                <g key={x} stroke={grass} strokeWidth="1.3" strokeLinecap="round">
                  {Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2 + g; const l = 11 + (i % 3) * 3; return <line key={i} x1={x} y1="148" x2={x + Math.cos(a) * l} y2={148 + Math.sin(a) * l} />; })}
                  <circle cx={x} cy="148" r="2" fill={grass} stroke="none" />
                </g>
              ))}
              {[[326, 150], [394, 150], [326, 236], [394, 236]].map(([x, y]) => (
                <g key={`${x}-${y}`}>
                  <circle cx={x} cy={y} r="11" fill="#f3cf4f" opacity="0.32" />
                  <circle cx={x} cy={y} r="3.6" fill="#f3cf4f" stroke={INK} strokeWidth="1" />
                </g>
              ))}
            </g>
          )}

          {/* artistic: two placed pieces, one in the bed and one on an island in the lawn */}
          {artist && (
            <g className="plan-in">
              <circle cx="584" cy="372" r="30" fill={tone.wash} opacity="0.72" />
              <circle cx="584" cy="372" r="30" fill="none" stroke={INK} strokeWidth="1.2" strokeDasharray="9 3" />
              {[[584, 372], [150, 196]].map(([x, y]) => (
                <g key={`${x}-${y}`} fill="none" stroke="#b9482f" strokeWidth="1.6">
                  <circle cx={x} cy={y} r="11" /><circle cx={x} cy={y} r="5" fill="#efb23a" stroke="none" />
                  <path d={`M${x - 15} ${y}h30M${x} ${y - 15}v30`} strokeWidth="1" />
                </g>
              ))}
            </g>
          )}

          {/* the front edge: chopped stone, or a crisp steel line for the modern bed */}
          <g key={`edge-${style}`} className="plan-in" fill="none" strokeLinejoin="round">
            {modern
              ? <path d={front} stroke={INK} strokeWidth="2.6" />
              : <><path d={front} stroke={INK} strokeWidth="7.5" strokeLinecap="round" /><path d={front} stroke="#efe8d6" strokeWidth="5" strokeDasharray="12 3" /></>}
          </g>

          {/* border planting along the edge */}
          <g key={`border-${planting}-${style}`} className="plan-in">
            {BORDER_X.map((x, i) => {
              const y = f(x) - 27;
              return planting === "hedge" ? (
                <g key={x}>
                  <circle cx={x} cy={y} r="23" fill="#7fa56b" opacity="0.78" />
                  <circle cx={x} cy={y} r="23" fill="none" stroke="#2c4a31" strokeWidth="1.5" strokeDasharray="7 2.5" />
                  {Array.from({ length: 6 }, (_, k) => { const a = (k / 6) * Math.PI * 2 + i; return <line key={k} x1={x + Math.cos(a) * 6} y1={y + Math.sin(a) * 6} x2={x + Math.cos(a) * 15} y2={y + Math.sin(a) * 15} stroke="#2c4a31" strokeWidth="0.9" opacity="0.7" />; })}
                  <circle cx={x} cy={y} r="2" fill="#2c4a31" />
                </g>
              ) : (
                <g key={x}>
                  <circle cx={x} cy={y} r="22" fill="#8fae78" opacity="0.7" />
                  <circle cx={x} cy={y} r="22" fill="none" stroke="#3b5a3a" strokeWidth="1.2" />
                  {Array.from({ length: 6 }, (_, k) => { const a = (k / 6) * Math.PI * 2 + i * 0.7; const d = k % 2 ? 13 : 8; return <circle key={k} cx={x + Math.cos(a) * d} cy={y + Math.sin(a) * d} r="5" fill={k % 2 ? "#d9486b" : "#ee7f98"} stroke="#7d2740" strokeWidth="0.8" />; })}
                </g>
              );
            })}
          </g>

          {/* the walk from the street to the door */}
          <g key={`walk-${style}`} className="plan-in">
            {artist ? (
              [150, 196, 244, 292, 340, 388].map((y, i) => <polygon key={y} points={rock(360 + (i % 2 ? 7 : -7), y, 17, i + 40)} fill="#ece6d6" stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />)
            ) : (
              <>
                <rect x={WALK.x1} y={WALL + 14} width={WALK.x2 - WALK.x1} height={428 - WALL - 14} fill="#ece6d6" stroke={INK} strokeWidth="1.3" />
                {Array.from({ length: modern ? 6 : 13 }, (_, i) => { const y = WALL + 14 + (i + 1) * (modern ? 46 : 22); return <line key={i} x1={WALK.x1} x2={WALK.x2} y1={y} y2={y} stroke={INK} strokeWidth={modern ? 1.6 : 0.8} opacity="0.75" />; })}
              </>
            )}
          </g>

          {/* the house: hatched walls, windows, the front door and its swing */}
          <rect x="70" y="44" width="580" height={WALL - 44} fill={PAPER} />
          <rect x="70" y="44" width="580" height={WALL - 44} fill={`url(#${uid}-hatch)`} />
          <path d={`M70 ${WALL}V44H650V${WALL}`} fill="none" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <path d={`M70 ${WALL}H343M377 ${WALL}H650`} stroke={INK} strokeWidth="3" />
          {[150, 250, 470, 570].map((x) => <g key={x}><rect x={x - 26} y={WALL - 3.5} width="52" height="7" fill={PAPER} stroke={INK} strokeWidth="0.9" /><line x1={x - 26} x2={x + 26} y1={WALL} y2={WALL} stroke={INK} strokeWidth="0.8" /></g>)}
          <path d={`M343 ${WALL}V${WALL - 34}A34 34 0 0 1 377 ${WALL}`} fill="none" stroke={INK} strokeWidth="1" />
          <rect x="332" y={WALL} width="56" height="14" fill="#ece6d6" stroke={INK} strokeWidth="1.3" />
        </g>

        {/* lettering sits outside the hand filter so it stays crisp */}
        <text x="360" y="78" textAnchor="middle" fontSize="10" letterSpacing="3.5" fill={INK} fontFamily={mono} opacity="0.85">RESIDENCE</text>
        <text x="62" y="402" fontSize="9" letterSpacing="2.6" fill="#55713a" fontFamily={mono}>LAWN</text>

        <Note n={keynotes.mulch} x={658} y={142} />
        <Note n={keynotes.edge} x={112} y={f(112) + 40} to={[112, f(112) + 3]} />
        <Note n={keynotes.border} x={540} y={f(498) + 32} to={[504, f(498) - 12]} />
        <Note n={keynotes.stone} x={stones === 1 ? 300 : 458} y={stones === 1 ? 134 : 236} to={stones === 1 ? [318, 150] : [430, 212]} />
        {blooms > 0 && <Note n={keynotes.color} x={212} y={150} to={[236, 180]} />}
        {modern && <Note n={keynotes.grass} x={66} y={176} to={[100, 156]} />}
        {modern && <Note n={keynotes.light} x={420} y={134} to={[398, 147]} />}
        {artist && <Note n={keynotes.art} x={628} y={336} to={[598, 362]} />}

        {/* the front edge, dimensioned */}
        <g stroke={INK} strokeWidth="0.9" opacity="0.8">
          <line x1={LEFT} x2={RIGHT} y1="446" y2="446" />
          <line x1={LEFT} x2={LEFT} y1="440" y2="452" /><line x1={RIGHT} x2={RIGHT} y1="440" y2="452" />
        </g>
        <rect x="286" y="439" width="148" height="14" fill={PAPER} />
        <text x="360" y="449.5" textAnchor="middle" fontSize="9" letterSpacing="1.8" fill={INK} fontFamily={mono}>FRONT EDGE ≈ {edgeOf(design)} FT</text>

        {/* title block */}
        <g fontFamily={mono} fill={INK}>
          <text x="28" y="477" fontSize="9" letterSpacing="2.2" fontWeight="600">FRONT BED · PLANTING PLAN</text>
          <text x={W - 28} y="477" textAnchor="end" fontSize="9" letterSpacing="1.8" opacity="0.8">{STYLE_NAME[style].toUpperCase()} · ≈ {areaOf(design).toLocaleString("en-US")} SQ FT · CONCEPT, NOT TO SCALE</text>
        </g>
      </svg>
      <figcaption className="sr-only">
        Concept plan drawn from your choices ({STONE_LABELS[stones]}-scale stone), not a survey of your yard. Add a photo to see the design on your own property.
      </figcaption>
    </figure>
  );
}
