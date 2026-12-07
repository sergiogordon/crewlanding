/**
 * The designer concierge's design model. Pure functions, no I/O, safe on the
 * client and in the Eve agent's tools.
 *
 * Decision: the model (or the offline interpreter) only ever proposes a *patch*
 * to the design. The quote is computed here, from fictional cost lines, by the
 * same priceScope() the estimate flow uses. The assistant never states a price.
 * All figures are made up for the demo.
 */
import { priceScope, type CostItem, type Pricing, type ScopeLine } from "../estimate/pricing";
import type { EstimateDraft } from "../estimate/types";

export const MULCHES = ["hardwood", "cedar", "black"] as const;
export const PLANTINGS = ["hedge", "roses"] as const;
export const STYLES = ["classic", "modern", "artist"] as const;
export const STONE_SCALES = [1, 2, 3, 4] as const;
export const STONE_LABELS = { 1: "gravel", 2: "river rock", 3: "cobble", 4: "boulders" } as const;
export const MAX_COLOR = 3;

export type Mulch = (typeof MULCHES)[number];
export type Planting = (typeof PLANTINGS)[number];
export type Style = (typeof STYLES)[number];
export type StoneScale = (typeof STONE_SCALES)[number];

export type Design = {
  mulch: Mulch;
  planting: Planting;
  /** 0 = green only, 3 = full seasonal color. */
  color: 0 | 1 | 2 | 3;
  stones: StoneScale;
  style: Style;
};
export type DesignPatch = Partial<Design>;

// The starting bed. It matches the starting design stated in agent/instructions.md.
export const DEFAULT_DESIGN: Design = { mulch: "hardwood", planting: "hedge", color: 1, stones: 2, style: "classic" };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));
const pick = <T extends string>(list: readonly T[], v: unknown): T | undefined => (list as readonly unknown[]).includes(v) ? (v as T) : undefined;

/** Drops anything that isn't a valid design field, so a bad model answer changes nothing. */
export function cleanPatch(input: unknown): DesignPatch {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const patch: DesignPatch = {};
  const mulch = pick(MULCHES, o.mulch);
  const planting = pick(PLANTINGS, o.planting);
  const style = pick(STYLES, o.style);
  if (mulch) patch.mulch = mulch;
  if (planting) patch.planting = planting;
  if (style) patch.style = style;
  if (typeof o.color === "number" && Number.isFinite(o.color)) patch.color = clamp(o.color, 0, MAX_COLOR) as Design["color"];
  if (typeof o.stones === "number" && Number.isFinite(o.stones)) patch.stones = clamp(o.stones, 1, 4) as StoneScale;
  return patch;
}

// Patches merge over the current design; cleaning again here makes this safe to call on raw input.
export function applyPatch(design: Design, patch: DesignPatch): Design {
  return { ...design, ...cleanPatch(patch) };
}

export function changedFields(before: Design, after: Design): (keyof Design)[] {
  return (Object.keys(before) as (keyof Design)[]).filter((k) => before[k] !== after[k]);
}

// ---------- Offline interpreter ----------
// Handles the common requests without a model, so the demo works with no keys
// and the preview never waits on the network. The Eve agent does the same job
// with a model and calls the same update_design tool.

export type Interpretation = { patch: DesignPatch; understood: boolean };

export function interpret(text: string, current: Design): Interpretation {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9\s'-]/g, " ")} `;
  const has = (re: RegExp) => re.test(t);
  const patch: DesignPatch = {};

  if (has(/\b(start over|reset|undo everything|original)\b/)) return { patch: { ...DEFAULT_DESIGN }, understood: true };

  if (has(/\bblack\b|\bdark mulch\b|\bcharcoal\b/)) patch.mulch = "black";
  else if (has(/\bcedar\b|\bred mulch\b/)) patch.mulch = "cedar";
  else if (has(/\bbrown mulch\b|\bhardwood\b|\bnatural mulch\b/)) patch.mulch = "hardwood";

  // "roses instead of hedges" / "hedges instead of roses" / "swap the hedges for roses"
  const swap = t.match(/\b(rose|roses|hedge|hedges|boxwood)\s+(?:instead of|rather than|over|in place of)\s+(?:the\s+)?(rose|roses|hedge|hedges|boxwood)\b/)
    ?? t.match(/\b(?:replace|swap|trade|change)\s+(?:out\s+)?(?:the\s+)?(rose|roses|hedge|hedges|boxwood)\s+(?:with|for|to)\s+(?:some\s+)?(rose|roses|hedge|hedges|boxwood)\b/);
  const kind = (w: string): Planting => (w.startsWith("rose") ? "roses" : "hedge");
  if (swap) {
    const replace = /\b(?:replace|swap|trade|change)\b/.test(swap[0]);
    patch.planting = replace ? kind(swap[2]) : kind(swap[1]);
  } else if (has(/\broses?\b/) && !has(/\b(no|without|remove|lose)\s+(the\s+)?roses?\b/)) patch.planting = "roses";
  else if (has(/\b(hedges?|boxwood)\b/) && !has(/\b(no|without|remove|lose|ditch)\s+(the\s+)?(hedges?|boxwood)\b/)) patch.planting = "hedge";

  if (has(/\b(lots of|loads of|so much|full of|vibrant|riot of)\s+(color|colour)\b|\bvibrant\b|\bcolorful\b/)) patch.color = 3;
  else if (has(/\b(more|extra|add|some|brighter|pop of)\s+(color|colour|flowers|blooms)\b|\bbrighter\b|\bpop\b/)) patch.color = clamp(current.color + 1, 0, MAX_COLOR) as Design["color"];
  else if (has(/\b(less|fewer|no|calmer|quieter)\s+(color|colour|flowers)\b|\bcalm\b|\bmonochrome\b|\ball green\b/)) patch.color = clamp(current.color - 1, 0, MAX_COLOR) as Design["color"];

  if (has(/\b(scale up|bigger|larger|big|chunkier|boulders?)\b.*\b(stones?|rocks?|boulders?)\b|\b(stones?|rocks?)\b.*\b(bigger|larger|scale up)\b|\bboulders?\b/)) patch.stones = clamp(current.stones + 1, 1, 4) as StoneScale;
  else if (has(/\b(scale down|smaller|finer|tiny|little)\b.*\b(stones?|rocks?)\b|\b(stones?|rocks?)\b.*\b(smaller|scale down)\b/)) patch.stones = clamp(current.stones - 1, 1, 4) as StoneScale;

  if (has(/\b(modern|contemporary|minimal|minimalist|clean lines|sleek)\b/)) patch.style = "modern";
  else if (has(/\b(artist|artistic|artsy|sculptural|whimsical|eclectic|painterly)\b/)) patch.style = "artist";
  else if (has(/\b(classic|traditional|cottage|timeless)\b/)) patch.style = "classic";

  const clean = cleanPatch(patch);
  return { patch: clean, understood: Object.keys(clean).length > 0 };
}

// ---------- Words ----------

const MULCH_NAME: Record<Mulch, string> = { hardwood: "hardwood mulch", cedar: "cedar mulch", black: "black mulch" };

export function describeDesign(d: Design) {
  const color = ["calm, mostly green", "a little color", "plenty of color", "full seasonal color"][d.color];
  return `${d.style} style, ${MULCH_NAME[d.mulch]}, ${d.planting === "roses" ? "shrub roses" : "clipped hedges"} along the front, ${color}, ${STONE_LABELS[d.stones]}-scale stone`;
}

export function describeChange(before: Design, after: Design) {
  const parts = changedFields(before, after).map((k) => {
    switch (k) {
      case "mulch": return `switched to ${MULCH_NAME[after.mulch]}`;
      case "planting": return after.planting === "roses" ? "swapped the hedges for shrub roses" : "brought the hedges back";
      case "color": return after.color > before.color ? "added more color" : "calmed the color down";
      case "stones": return after.stones > before.stones ? `scaled the stone up to ${STONE_LABELS[after.stones]}` : `scaled the stone down to ${STONE_LABELS[after.stones]}`;
      case "style": return `moved the style to ${after.style}`;
    }
  });
  return parts.length ? `I ${parts.join(", ")}.` : "That's already how the design is, so nothing changed.";
}

// ---------- Quote ----------
// Fictional cost lines for a 240 sq ft front bed. Every figure is made up.

const row = (sku: string, name: string, category: string, unit: string, unitCost: number, laborMin: number): CostItem => ({ sku, name, category, unit, unitCost, laborMin });

export const CONCIERGE_SHEET: CostItem[] = [
  row("BED-PREP", "Bed prep and weed removal", "Labor", "100 sq ft", 0, 60),
  row("MULCH-HW", "Hardwood mulch, 3 in deep", "Mulch & soil", "cu yd", 34, 35),
  row("MULCH-CEDAR", "Cedar mulch, 3 in deep", "Mulch & soil", "cu yd", 42, 35),
  row("MULCH-BLACK", "Black dyed mulch, 3 in deep", "Mulch & soil", "cu yd", 48, 35),
  row("EDGE-STONE", "Chopped limestone edging", "Edging", "lin ft", 6.5, 8),
  row("EDGE-STEEL", "Steel edging, 4 in", "Edging", "10 ft", 29, 20),
  row("HEDGE-3G", "Clipped hedge shrub, 3 gal", "Plants", "each", 24, 12),
  row("ROSE-3G", "Shrub rose, 3 gal", "Plants", "each", 34, 14),
  row("BLOOM-1G", "Seasonal color perennial, 1 gal", "Plants", "each", 8.5, 6),
  row("GRASS-5G", "Ornamental grass, 5 gal", "Plants", "each", 38, 18),
  row("STONE-GRAVEL", "Accent gravel, 1 to 2 in", "Stone", "ton", 68, 75),
  row("STONE-RIVER", "River rock, 2 to 4 in", "Stone", "ton", 96, 90),
  row("STONE-COBBLE", "Cobble, 4 to 8 in", "Stone", "ton", 142, 130),
  row("STONE-BOULDER", "Set accent boulders", "Stone", "ton", 210, 240),
  row("LIGHT-PATH", "Low-voltage path light", "Lighting", "each", 42, 25),
  row("ART-ACCENT", "Garden art placement", "Accents", "each", 120, 45),
  row("HAUL", "Haul-off and dump fee", "Labor", "load", 85, 45),
];

export const CONCIERGE_PRICING = { laborRate: 62, markupPct: 18, supplier: "Sample supply yard" } as const;

/**
 * Maps a design to scope lines (SKU + quantity). This is where "black mulch" or
 * "roses instead of hedges" becomes money: each choice swaps which SKU is used
 * (mulch type, edging, plant, stone size) or how many of an add-on are included
 * (seasonal color 0/12/24/40 plants; modern adds grasses and lights; artist adds
 * garden art). Quantities are fixed for the sample 240 sq ft bed.
 */
export function designScope(d: Design): ScopeLine[] {
  const stoneSku = ["STONE-GRAVEL", "STONE-RIVER", "STONE-COBBLE", "STONE-BOULDER"][d.stones - 1];
  const bloom = [0, 12, 24, 40][d.color];
  const scope: ScopeLine[] = [
    { sku: "BED-PREP", qty: 2.4, why: "240 sq ft front bed" },
    { sku: d.mulch === "black" ? "MULCH-BLACK" : d.mulch === "cedar" ? "MULCH-CEDAR" : "MULCH-HW", qty: 2.2, why: "240 sq ft at 3 in deep" },
    d.style === "modern" ? { sku: "EDGE-STEEL", qty: 6, why: "60 ft of crisp steel edge" } : { sku: "EDGE-STONE", qty: 60, why: "60 ft of stone edge" },
    d.planting === "roses" ? { sku: "ROSE-3G", qty: 14, why: "front border, about 4 ft apart" } : { sku: "HEDGE-3G", qty: 14, why: "front border, about 4 ft apart" },
    { sku: stoneSku, qty: d.stones === 4 ? 1.5 : 1, why: `${STONE_LABELS[d.stones]} accents` },
    { sku: "HAUL", qty: 1, why: "old mulch and clippings" },
  ];
  if (bloom) scope.push({ sku: "BLOOM-1G", qty: bloom, why: "seasonal color in the bed" });
  if (d.style === "modern") scope.push({ sku: "GRASS-5G", qty: 6, why: "repeating grasses" }, { sku: "LIGHT-PATH", qty: 4, why: "wash the facade" });
  if (d.style === "artist") scope.push({ sku: "ART-ACCENT", qty: 2, why: "focal pieces placed with the stone" });
  return scope;
}

/**
 * Design -> scope -> priceScope() -> Pricing. The concierge UI, the brief and the
 * server-side estimate all call this same path, which is why the number on the
 * page is the number on the quote. How priceScope derives the estimate:
 *  - inputs: the scope lines (SKU + quantity) from designScope, the concierge
 *    cost sheet (unit cost, labor minutes per unit) and the labor rate / markup;
 *  - per line: materials = qty x unit cost x (1 + markup), labor = labor hours x
 *    hourly rate, line total = materials + labor;
 *  - roll-up: line totals sum to a subtotal, which is widened into a low/high
 *    range (about 10% under, 15% over, rounded outward) so the homeowner sees a
 *    range rather than a single committed number.
 * Each change the homeowner makes alters the scope, so the range moves with it.
 */
export function priceDesign(d: Design): Pricing {
  return priceScope(designScope(d), CONCIERGE_SHEET, CONCIERGE_PRICING);
}

export const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** The note that rides along with the quote request. Short: the quote note holds 800 characters. */
export function designBrief(d: Design, p: Pricing = priceDesign(d)) {
  return `Designer concierge brief (sample figures): ${describeDesign(d)}. Estimated range ${money(p.low)} to ${money(p.high)}.`;
}

// Browser event the concierge fires when the homeowner clicks "Get this quote";
// quote-intake.tsx listens for it and keeps the design for the POST to /api/quote.
export const CONCIERGE_BRIEF_EVENT = "concierge:brief";
/** `design` rides along so the quote is built from the same selections, not re-guessed from the note. */
export type ConciergeBriefDetail = { brief: string; design: Design };

/** Validates a design from an untrusted request: anything missing or invalid falls back to the default. */
export function parseDesign(input: unknown): Design | null {
  if (!input || typeof input !== "object") return null;
  return applyPatch(DEFAULT_DESIGN, input as DesignPatch);
}

/**
 * The quote estimate for a concierge design. The scope is the concierge's own
 * (designScope) and it is priced by priceScope from CONCIERGE_SHEET, so the
 * estimate page shows the same range and line items the concierge showed.
 * No model is involved, so nothing can drift.
 */
export function conciergeDraft(d: Design, p: Pricing = priceDesign(d)): EstimateDraft {
  const names = p.lines.map((l) => l.name.toLowerCase());
  return {
    usable: true,
    summary: `Here is the estimate for the design you built with the designer concierge: ${describeDesign(d)}. Every line is priced from the sample cost sheet and matches the range the concierge showed.`,
    observations: ["Built from your concierge selections, not read from photos", "Quantities assume a 240 sq ft front bed and about 60 ft of edge"],
    concept: { title: `${d.style[0].toUpperCase()}${d.style.slice(1)} ${d.planting === "roses" ? "Rose Garden" : "Hedge Border"} Concept`, description: `${describeDesign(d)}.` },
    scope: designScope(d).map((l) => ({ sku: l.sku, qty: l.qty, why: l.why ?? "" })),
    assumptions: ["Quantities are for the sample 240 sq ft bed until someone measures", "Final price is confirmed on a site visit"],
    renderPrompt: `Redraw the front bed with: ${names.join(", ")}. Style: ${d.style}. Keep it achievable in one install.`,
    confidence: "medium",
  };
}

/** Snapshot of the sheet the concierge priced from, in the shape the estimate flow stores. */
export const conciergeSheetSnapshot = () => ({ items: CONCIERGE_SHEET, laborRate: CONCIERGE_PRICING.laborRate, markupPct: CONCIERGE_PRICING.markupPct, supplier: CONCIERGE_PRICING.supplier });
