import { LAWN_FINISH } from "../estimate/concepts";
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

// The sample bed every default quantity was written for. A homeowner's stated size
// scales those quantities; with no stated size the numbers (and the demo range) are unchanged.
export const SAMPLE_AREA = 240;
export const SAMPLE_EDGE = 60;
/** Sane bounds: below the minimum isn't a crew job, above the maximum needs a site visit. */
export const AREA_RANGE = { min: 50, max: 2000 } as const;
export const EDGE_RANGE = { min: 10, max: 400 } as const;

export type Mulch = (typeof MULCHES)[number];
export type Planting = (typeof PLANTINGS)[number];
export type Style = (typeof STYLES)[number];
export type StoneScale = (typeof STONE_SCALES)[number];

export const CUSTOM_KINDS = ["bedBorder", "treeBorder", "stone", "shrub", "flower", "light", "accent", "labor"] as const;
type CustomItem = { kind: typeof CUSTOM_KINDS[number]; label: string; quantity?: number };

function cleanCustom(items: unknown[]): CustomItem[] {
  const unique = new Map<string, CustomItem>();
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const { kind: raw, label: text, quantity } = item as Record<string, unknown>;
    const kind = pick(CUSTOM_KINDS, raw);
    if (!kind || typeof text !== "string") continue;
    const label = text.replace(/[^\p{L}\p{N} .,'()-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
    if (!label) continue;
    const key = kind === "bedBorder" || kind === "treeBorder" ? kind : label.toLowerCase();
    const line: CustomItem = { kind, label };
    if (typeof quantity === "number" && Number.isFinite(quantity) && quantity > 0) {
      line.quantity = Math.min(400, Math.max(0.25, Math.round(quantity * 4) / 4));
    }
    unique.set(key, line);
    if (unique.size >= 6) break;
  }
  return [...unique.values()];
}

export type Design = {
  custom?: CustomItem[];
  mulch: Mulch;
  planting: Planting;
  /** 0 = green only, 3 = full seasonal color. */
  color: 0 | 1 | 2 | 3;
  stones: StoneScale;
  style: Style;
  /** Bed area in sq ft. Missing means the sample bed (SAMPLE_AREA). */
  area?: number;
  /** Edging / front border length in ft. Missing means the sample bed (SAMPLE_EDGE). */
  edge?: number;
};
export type DesignPatch = Partial<Design>;

// The starting bed. It matches the starting design stated in agent/instructions/popup.ts.
export const DEFAULT_DESIGN: Design = { mulch: "hardwood", planting: "hedge", color: 1, stones: 2, style: "classic", area: SAMPLE_AREA, edge: SAMPLE_EDGE };

/** The sizes a design is priced at. */
export const areaOf = (d: Design) => d.area ?? SAMPLE_AREA;
export const edgeOf = (d: Design) => d.edge ?? SAMPLE_EDGE;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));
const pick = <T extends string>(list: readonly T[], v: unknown): T | undefined => (list as readonly unknown[]).includes(v) ? (v as T) : undefined;

/** Drops anything that isn't a valid design field, so a bad model answer changes nothing. */
export function cleanPatch(input: unknown): DesignPatch {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const patch: DesignPatch = {};
  if (Array.isArray(o.custom)) {
    const items = cleanCustom(o.custom);
    if (items.length || !o.custom.length) patch.custom = items;
  }
  const mulch = pick(MULCHES, o.mulch);
  const planting = pick(PLANTINGS, o.planting);
  const style = pick(STYLES, o.style);
  if (mulch) patch.mulch = mulch;
  if (planting) patch.planting = planting;
  if (style) patch.style = style;
  if (typeof o.color === "number" && Number.isFinite(o.color)) patch.color = clamp(o.color, 0, MAX_COLOR) as Design["color"];
  if (typeof o.stones === "number" && Number.isFinite(o.stones)) patch.stones = clamp(o.stones, 1, 4) as StoneScale;
  if (typeof o.area === "number" && Number.isFinite(o.area)) patch.area = clamp(o.area, AREA_RANGE.min, AREA_RANGE.max);
  if (typeof o.edge === "number" && Number.isFinite(o.edge)) patch.edge = clamp(o.edge, EDGE_RANGE.min, EDGE_RANGE.max);
  return patch;
}

// Patches merge over the current design; cleaning again here makes this safe to call on raw input.
export function applyPatch(design: Design, patch: DesignPatch): Design {
  const next = { ...design, ...cleanPatch(patch) };
  if (!next.custom?.length) delete next.custom;
  const bed = next.custom?.find(item => item.kind === "bedBorder");
  if (bed?.quantity) {
    next.edge = clamp(bed.quantity, EDGE_RANGE.min, EDGE_RANGE.max);
    next.custom = next.custom?.map(item => item === bed ? { kind: bed.kind, label: bed.label } : item);
  }
  return next;
}

export function changedFields(before: Design, after: Design): (keyof Design)[] {
  const sizeOf = (d: Design, k: keyof Design) => (k === "area" ? areaOf(d) : k === "edge" ? edgeOf(d) : d[k]);
  const keys: (keyof Design)[] = ["mulch", "planting", "color", "stones", "style", "area", "edge"];
  const changed = keys.filter(k => sizeOf(before, k) !== sizeOf(after, k));
  if (JSON.stringify(before.custom) !== JSON.stringify(after.custom)) changed.push("custom");
  return changed;
}

// ---------- Stated sizes ----------
// "400 sq ft", "20x20", "80 linear ft of edging". Parsed here, deterministically, so a stated
// size always reaches priceScope (whether the offline helper or the model handled the turn)
// and the reply can only quote numbers that were actually priced.

const NUM = String.raw`(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)`;
const num = (v: string) => Number(v.replace(/,/g, ""));
const SQFT = String.raw`(?:sq\.?\s*(?:ft|feet|foot)|square\s*(?:feet|foot|ft)|sqft|sf|ft2|ft\u00b2)`;
const FT = String.raw`(?:linear\s*(?:ft|feet|foot)|lin\.?\s*(?:ft|feet)|running\s*(?:ft|feet)|feet|foot|ft|')`;

export type StatedSize = { area?: number; edge?: number; notes: string[] };

/** Pulls a stated bed area and edge length out of free text. Clamped to AREA_RANGE / EDGE_RANGE. */
export function parseSize(text: string): StatedSize {
  const t = text.toLowerCase().replace(/[\u2019\u2032]/g, "'").replace(/[\u00d7]/g, "x");
  const out: StatedSize = { notes: [] };
  let area: number | undefined;
  let edge: number | undefined;

  const sq = t.match(new RegExp(`${NUM}\\s*${SQFT}\\b`));
  if (sq) area = num(sq[1]);
  // 20x20, 20 x 30 ft, 20 ft by 30 ft -> area, and the perimeter as a first guess at edging.
  const dim = t.match(new RegExp(`${NUM}\\s*(?:${FT})?\\s*(?:x|by)\\s*${NUM}\\s*(?:${FT})?(?![\\w])`));
  let perimeter: number | undefined;
  if (dim && area === undefined) {
    const [a, b] = [num(dim[1]), num(dim[2])];
    area = a * b;
    perimeter = 2 * (a + b);
  }
  // "80 linear ft", "100 ft of edging", "edging is 90 ft", "border of 70 feet"
  const lin = t.match(new RegExp(`${NUM}\\s*(?:linear|lin\\.?|running)\\s*(?:ft|feet|foot)\\b`))
    ?? t.match(new RegExp(`${NUM}\\s*${FT}\\s*(?:long\\s*)?(?:of\\s*)?(?:stone\\s*|steel\\s*)?(?:edg\\w*|border|bed edge)\\b`))
    ?? t.match(new RegExp(`\\b(?:edg\\w*|border)\\s*(?:is|of|about|around|at|=|:)?\\s*(?:about|around|roughly)?\\s*${NUM}\\s*${FT}`));
  if (lin) edge = num(lin[1]);
  else if (perimeter !== undefined) edge = perimeter;

  if (area !== undefined && area > 0) {
    const c = clamp(area, AREA_RANGE.min, AREA_RANGE.max);
    if (c !== Math.round(area)) out.notes.push(`I capped the bed at ${c.toLocaleString("en-US")} sq ft, since ${area < AREA_RANGE.min ? "that's below what a crew visit covers" : "bigger jobs need a site visit"}`);
    out.area = c;
  }
  if (edge !== undefined && edge > 0) {
    const c = clamp(edge, EDGE_RANGE.min, EDGE_RANGE.max);
    if (c !== Math.round(edge)) out.notes.push(`I capped the edging at ${c} ft`);
    out.edge = c;
  }
  return out;
}

/** Turns a stated size into a patch. Area alone also rescales the edging (perimeter grows with the square root of area). */
export function sizePatch(size: StatedSize): DesignPatch {
  const patch: DesignPatch = {};
  if (size.area !== undefined) {
    patch.area = size.area;
    if (size.edge === undefined) patch.edge = Math.round(SAMPLE_EDGE * Math.sqrt(size.area / SAMPLE_AREA));
  }
  if (size.edge !== undefined) patch.edge = size.edge;
  return cleanPatch(patch);
}

/**
 * True when a reply quotes a bed size (sq ft or ft) that the design wasn't priced at.
 * The model's words are only shown if this is false.
 */
export function claimsUnpricedSize(reply: string, d: Design): boolean {
  const t = reply.toLowerCase();
  const priced = new Set([areaOf(d), edgeOf(d)]);
  for (const m of t.matchAll(new RegExp(`${NUM}\\s*(?:${SQFT}|linear\\s*(?:ft|feet|foot)|feet|foot|ft)\\b`, "g"))) {
    if (!priced.has(Math.round(num(m[1])))) return true;
  }
  return false;
}

// ---------- Offline interpreter ----------
// Handles the common requests without a model, so the demo works with no keys
// and the preview never waits on the network. The Eve agent does the same job
// with a model and calls the same update_design tool.

export type Interpretation = { patch: DesignPatch; understood: boolean; notes?: string[] };

export function interpret(text: string, current: Design): Interpretation {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9\s'-]/g, " ")} `;
  const has = (re: RegExp) => re.test(t);
  const patch: DesignPatch = {};

  if (has(/\b(start over|reset|undo everything|original)\b/)) return { patch: { ...DEFAULT_DESIGN }, understood: true, notes: [] };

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

  // A stone named outright ("cobble border", "river rock", "gravel") sets the scale; scaling words below only nudge it.
  const named = has(/\bcobble(?:s|stones?)?\b/) ? 3 : has(/\briver\s+(?:rock|stones?)\b/) ? 2 : has(/\bgravel\b|\bpea\s+stone\b/) ? 1 : undefined;
  if (named !== undefined && !has(/\b(scale up|scale down|bigger|larger|smaller|finer)\b/)) patch.stones = named as StoneScale;
  else if (has(/\b(scale up|bigger|larger|big|chunkier|boulders?)\b.*\b(stones?|rocks?|boulders?)\b|\b(stones?|rocks?)\b.*\b(bigger|larger|scale up)\b|\bboulders?\b/)) patch.stones = clamp(current.stones + 1, 1, 4) as StoneScale;
  else if (has(/\b(scale down|smaller|finer|tiny|little)\b.*\b(stones?|rocks?)\b|\b(stones?|rocks?)\b.*\b(smaller|scale down)\b/)) patch.stones = clamp(current.stones - 1, 1, 4) as StoneScale;

  if (has(/\b(modern|contemporary|minimal|minimalist|clean lines|sleek)\b/)) patch.style = "modern";
  else if (has(/\b(artist|artistic|artsy|sculptural|whimsical|eclectic|painterly)\b/)) patch.style = "artist";
  else if (has(/\b(classic|traditional|cottage|timeless)\b/)) patch.style = "classic";

  const size = parseSize(text);
  Object.assign(patch, sizePatch(size));

  const clean = cleanPatch(patch);
  return { patch: clean, understood: Object.keys(clean).length > 0, notes: size.notes };
}

// ---------- Words ----------

const MULCH_NAME: Record<Mulch, string> = { hardwood: "hardwood mulch", cedar: "cedar mulch", black: "black mulch" };

export function describeDesign(d: Design) {
  const color = ["calm, mostly green", "a little color", "plenty of color", "full seasonal color"][d.color];
  return `${d.style} style, ${MULCH_NAME[d.mulch]}, ${d.planting === "roses" ? "shrub roses" : "clipped hedges"} along the front, ${color}, ${STONE_LABELS[d.stones]}-scale stone, a ${areaOf(d)} sq ft bed with about ${edgeOf(d)} ft of edging` + (d.custom?.length ? `, plus custom allowances for ${d.custom.map(item => item.label).join(", ")}` : "");
}

export function describeChange(before: Design, after: Design) {
  const fields = changedFields(before, after);
  // Area and edge are reported once, as one phrase, using the sizes that were actually priced.
  const sized = fields.includes("area") || fields.includes("edge");
  const parts = fields.filter((k) => k !== "edge" && k !== "area").map((k) => {
    switch (k) {
      case "custom": return after.custom?.length ? "updated the custom allowances" : "removed the custom allowances";
      case "mulch": return `switched to ${MULCH_NAME[after.mulch]}`;
      case "planting": return after.planting === "roses" ? "swapped the hedges for shrub roses" : "brought the hedges back";
      case "color": return after.color > before.color ? "added more color" : "calmed the color down";
      case "stones": return after.stones > before.stones ? `scaled the stone up to ${STONE_LABELS[after.stones]}` : `scaled the stone down to ${STONE_LABELS[after.stones]}`;
      case "style": return `moved the style to ${after.style}`;
    }
  });
  if (sized) parts.push(`sized the bed to ${areaOf(after).toLocaleString("en-US")} sq ft with about ${edgeOf(after)} ft of edging`);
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

// Use comparable rates from the same demo sheet. The agent can select a basis, never a dollar amount.
const proxySku = {
  bedBorder: "EDGE-STONE", treeBorder: "EDGE-STONE", stone: "STONE-RIVER",
  shrub: "HEDGE-3G", flower: "BLOOM-1G", light: "LIGHT-PATH", accent: "ART-ACCENT",
} as const;

function allowances(d: Design) {
  return (d.custom ?? []).map(({ kind, label, quantity }, index) => {
    const basis = kind === "labor"
      ? row("LABOR", "Crew labor only, materials excluded", "Labor", "hour", 0, 60)
      : CONCIERGE_SHEET.find(item => item.sku === proxySku[kind])!;
    const sku = `ALLOW-${index}`;
    const qty = quantity ?? (kind === "bedBorder" ? edgeOf(d) : kind === "treeBorder" ? 12 : 1);
    const why = `Allowance based on ${basis.name.toLowerCase()} at ${qty} ${basis.unit}. Confirm on site.`;
    return {
      item: { ...basis, sku, name: label, allowance: true },
      line: { sku, qty, why },
    };
  });
}

function designSheet(d: Design) {
  return d.custom?.length ? [...CONCIERGE_SHEET, ...allowances(d).map(a => a.item)] : CONCIERGE_SHEET;
}

export const CONCIERGE_PRICING = { laborRate: 62, markupPct: 18, supplier: "Hood County Stone & Soil" } as const;

/**
 * Maps a design to scope lines (SKU + quantity). This is where "black mulch" or
 * "roses instead of hedges" becomes money: each choice swaps which SKU is used
 * (mulch type, edging, plant, stone size) or how many of an add-on are included
 * (seasonal color 0/12/24/40 plants; modern adds grasses and lights; artist adds
 * garden art). Quantities are written for the sample 240 sq ft bed / 60 ft of edge
 * and scaled by the design's stated area and edge (see parseSize).
 */
export function designScope(d: Design): ScopeLine[] {
  const stoneSku = ["STONE-GRAVEL", "STONE-RIVER", "STONE-COBBLE", "STONE-BOULDER"][d.stones - 1];
  const bloom = [0, 12, 24, 40][d.color];
  const area = areaOf(d);
  const edge = edgeOf(d);
  // Every quantity below was written for the sample bed. Area-driven lines (prep, mulch, color,
  // stone, grasses, haul-off) scale by a; edge-driven lines (edging, border plants, lights) scale by e.
  // With the sample sizes both ratios are exactly 1, so the default quantities are unchanged.
  const a = area / SAMPLE_AREA;
  const e = edge / SAMPLE_EDGE;
  const atLeast1 = (n: number) => Math.max(1, Math.round(n));
  const scope: ScopeLine[] = [
    { sku: "BED-PREP", qty: area / 100, why: `${area} sq ft front bed` },
    { sku: d.mulch === "black" ? "MULCH-BLACK" : d.mulch === "cedar" ? "MULCH-CEDAR" : "MULCH-HW", qty: 2.2 * a, why: `${area} sq ft at 3 in deep` },
    d.style === "modern" ? { sku: "EDGE-STEEL", qty: edge / 10, why: `${edge} ft of crisp steel edge` } : { sku: "EDGE-STONE", qty: edge, why: `${edge} ft of stone edge` },
    d.planting === "roses" ? { sku: "ROSE-3G", qty: atLeast1(14 * e), why: "front border, about 4 ft apart" } : { sku: "HEDGE-3G", qty: atLeast1(14 * e), why: "front border, about 4 ft apart" },
    { sku: stoneSku, qty: (d.stones === 4 ? 1.5 : 1) * a, why: `${STONE_LABELS[d.stones]} accents` },
    { sku: "HAUL", qty: atLeast1(a), why: "old mulch and clippings" },
  ];
  if (bloom) scope.push({ sku: "BLOOM-1G", qty: Math.round(bloom * a), why: "seasonal color in the bed" });
  if (d.style === "modern") scope.push({ sku: "GRASS-5G", qty: atLeast1(6 * a), why: "repeating grasses" }, { sku: "LIGHT-PATH", qty: atLeast1(4 * e), why: "wash the facade" });
  if (d.style === "artist") scope.push({ sku: "ART-ACCENT", qty: 2, why: "focal pieces placed with the stone" });
  // A custom bed border replaces the included edging. Tree rings are additional.
  const base = d.custom?.some(item => item.kind === "bedBorder")
    ? scope.filter(line => !line.sku.startsWith("EDGE-")) : scope;
  return [...base, ...allowances(d).map(a => a.line)];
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
  return priceScope(designScope(d), designSheet(d), CONCIERGE_PRICING);
}

export const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** The note that rides along with the quote request. Short: the quote note holds 800 characters. */
export function designBrief(d: Design, p: Pricing = priceDesign(d)) {
  return `Designer concierge brief: ${describeDesign(d)}. Estimated range ${money(p.low)} to ${money(p.high)}.`;
}

// Browser event the concierge fires when the homeowner clicks "Get this quote";
// quote-intake.tsx listens for it and keeps the design for the POST to /api/quote.
export const CONCIERGE_BRIEF_EVENT = "concierge:brief";
/** Which of a site's services the concierge's work belongs to (beds, mulch, planting). Undefined if none fits. */
export const conciergeService = (services: readonly string[]) => services.find((s) => /mulch|flower|plant|\bbeds?\b|garden/i.test(s));

/** `design` rides along so the quote is built from the same selections, not re-guessed from the note. */
export type BriefPhoto = { id: string; url: string; label: string };
/** `photos` are the yard photos the visitor already uploaded in the concierge; the quote form reuses them. */
export type ConciergeBriefDetail = { brief: string; design: Design; photos?: BriefPhoto[] };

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
  return {
    usable: true,
    summary: `Here is the estimate for the design you built with the designer concierge: ${describeDesign(d)}. ${p.provisional ? "Starred items use provisional rates. Final pricing may change on site." : "Prices use the crew’s current cost sheet."}`,
    observations: ["Built from your concierge selections, not read from photos", `Quantities assume a ${areaOf(d)} sq ft front bed and about ${edgeOf(d)} ft of edge`],
    concept: { title: `${d.style[0].toUpperCase()}${d.style.slice(1)} ${d.planting === "roses" ? "Rose Garden" : "Hedge Border"} Concept`, description: `${describeDesign(d)}.` },
    scope: designScope(d).map((l) => ({ sku: l.sku, qty: l.qty, why: l.why ?? "" })),
    assumptions: [areaOf(d) === SAMPLE_AREA && edgeOf(d) === SAMPLE_EDGE
        ? "Quantities assume a typical 240 sq ft bed, not measured at your property, until someone measures"
        : `Quantities use the ${areaOf(d)} sq ft bed and ${edgeOf(d)} ft of edge you stated, until someone measures`, "Final price is confirmed on a site visit"],
    renderPrompt: buildRenderPrompt(d),
    confidence: "medium",
  };
}

// ---------- Rendering prompt ----------
// The words an image model gets when it edits the visitor's own yard photo. Built only from the
// design, so the concierge preview and the estimate page ask for exactly the same picture.

/** Bump when the prompt changes meaning, so cached renderings are drawn again. */
export const RENDER_PROMPT_VERSION = 4;

const MULCH_LOOK: Record<Mulch, string> = {
  hardwood: "natural medium-brown shredded hardwood mulch",
  cedar: "reddish-brown shredded cedar mulch",
  black: "black dyed mulch, a very dark near-black color",
};
const STONE_LOOK: Record<StoneScale, string> = {
  1: "a few small patches of fine gravel (1 to 2 in stones)",
  2: "scattered river rock (2 to 4 in rounded stones)",
  3: "scattered cobble (4 to 8 in rounded stones)",
  4: "a few large accent boulders (about 1.5 ft across) set into the bed",
};
const COLOR_LOOK = [
  "no seasonal flowers: the bed is all green and mulch",
  "a few small clusters of seasonal perennial flowers",
  "plenty of seasonal perennial flowers spread through the bed",
  "dense, full seasonal flower color throughout the bed",
];
const STYLE_LOOK: Record<Style, string> = {
  classic: "Classic, symmetrical, traditional layout with a gently curved front edge.",
  modern: "Modern, minimal layout with a straight front edge, ornamental grasses repeated through the bed and a few low-voltage path lights.",
  artist: "Artistic layout with a curved front edge and two sculptural garden-art pieces placed beside the stone.",
};

/** The design fields that change the picture, in a fixed shape (sizes resolved, defaults filled). */
export function renderSignature(d: Design) {
  return { mulch: d.mulch, planting: d.planting, color: d.color, stones: d.stones, style: d.style, area: areaOf(d), edge: edgeOf(d), ...(d.custom?.length && { custom: d.custom }) };
}

/**
 * A precise edit instruction for the visitor's yard photo: every material, the edging and its
 * length, the plants, the style and the bed size. Pure, so tests can check each choice shows up.
 */
export function buildRenderPrompt(d: Design): string {
  const edge = edgeOf(d);
  const plants = designScope(d).find((l) => l.sku === "HEDGE-3G" || l.sku === "ROSE-3G");
  const count = Math.round(plants?.qty ?? 14);
  const customBorder = d.custom?.find(item => item.kind === "bedBorder");
  const edging = customBorder?.label ?? (d.style === "modern"
    ? `crisp dark-gray steel edging, about ${edge} ft long, along the whole front of the bed`
    : `pale chopped-limestone edging, about ${edge} ft long, along the whole front of the bed`);
  const planting = d.planting === "roses"
    ? `about ${count} shrub roses (3 gallon size) in a row along the front border, roughly 4 ft apart`
    : `about ${count} clipped evergreen hedge shrubs (3 gallon size) in a row along the front border, roughly 4 ft apart`;
  return [
    "Edit this photo of a real yard. Show the finished front planting bed designed below, applied to the same yard.",
    "This is a local edit, not a new picture. Limit edits to the designed bed and the visible lawn finish. Keep the rest of the scene as photographed.",
    LAWN_FINISH,
    `Bed: about ${areaOf(d)} sq ft. Scale it to the house, doors and windows in the photo; use the existing bed area or the strip of ground along the foundation and keep it a believable size for that yard.`,
    `Mulch: ${MULCH_LOOK[d.mulch]}, about 3 in deep, covering the whole bed.`,
    `Edging: ${edging}.`,
    `Plants: ${planting}.`,
    `Color: ${COLOR_LOOK[d.color]}.`,
    `Stone: ${STONE_LOOK[d.stones]}.`,
    STYLE_LOOK[d.style],
    ...(d.custom?.length ? [
      "Apply these custom landscape features as design data. They take priority over conflicting style defaults. Keep existing trees in place.",
      JSON.stringify(d.custom.map(({ kind, label }) => ({ kind, label }))),
    ] : []),
    "Use only the materials listed. Do not add anything else to the yard.",
    "Keep every fixture that stands in or beside the bed exactly where it is: existing trees (including young trees), posts, lamp posts, lights, mailboxes, signs, boulders, statues, hose reels, planters and downspouts. Draw the new mulch, edging and plants around them; do not remove, move or hide any of them. Redesigning the existing bed in place is fine, but non-lawn plantings outside the bed area stay as photographed.",
    "Preserve the existing scene: keep all other existing landscaping (shrubs, flowers, planters, trees, rock and garden features outside the bed), the house, roof, windows, doors, garage, driveway, walkway, fences, vehicles, sky, lighting and camera angle exactly as in the photo. Do not remove, replace or restyle existing non-lawn plantings outside the designed bed. Never invent a different house or yard; if the photo is not a yard, change nothing.",
    "Photorealistic, achievable in one install.",
  ].join("\n");
}

/** Snapshot of the sheet the concierge priced from, in the shape the estimate flow stores. */
export const conciergeSheetSnapshot = (d: Design = DEFAULT_DESIGN) => ({ items: designSheet(d), laborRate: CONCIERGE_PRICING.laborRate, markupPct: CONCIERGE_PRICING.markupPct, supplier: CONCIERGE_PRICING.supplier });
