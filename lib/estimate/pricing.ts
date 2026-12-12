/**
 * The pricing engine. Pure functions, no I/O, no model.
 *
 * Decision: the model never does arithmetic and never names a price. It may only
 * pick SKUs that exist on the owner's cost sheet and suggest quantities. Every
 * dollar on an estimate is computed here from the owner's own numbers:
 *
 *   materials = qty x unit cost x (1 + markup)
 *   labor     = qty x labor minutes per unit / 60 x crew hourly rate
 *
 * Unknown SKUs are dropped and quantities are clamped, so a bad model answer
 * can make an estimate thinner, never invent a charge.
 */
/** Most lines a cost sheet can hold. Enforced in the editor and on save. */
export const COST_SHEET_MAX = 80;

export const ALLOWANCE_NOTE = "* Includes provisional allowances. The final quote may change after the crew confirms materials and measurements on site.";

export type CostItem = {
  allowance?: boolean;
  sku: string;
  name: string;
  category: string;
  unit: string;
  unitCost: number;
  laborMin: number;
};

export type ScopeLine = { sku: string; qty: number; why?: string };

export type PricedLine = {
  allowance?: boolean;
  sku: string;
  name: string;
  category: string;
  unit: string;
  qty: number;
  unitCost: number;
  materials: number;
  laborHours: number;
  labor: number;
  total: number;
  why?: string;
};

export type Pricing = {
  provisional?: boolean;
  lines: PricedLine[];
  materials: number;
  labor: number;
  laborHours: number;
  subtotal: number;
  low: number;
  high: number;
  laborRate: number;
  markupPct: number;
  supplier: string;
  dropped: string[];
};

const MAX_QTY = 400;
const cents = (n: number) => Math.round(n * 100) / 100;
const roundTo = (n: number, step: number, dir: "down" | "up") => (dir === "down" ? Math.floor(n / step) : Math.ceil(n / step)) * step;

/**
 * Scope lines + cost sheet -> priced lines and a customer-facing range.
 * Steps: (1) drop unknown SKUs and bad quantities, merge duplicates, cap qty;
 * (2) round qty to quarter units; (3) price each line (materials with markup,
 * labor from minutes x hourly rate); (4) sum and widen into low/high.
 * Used by both the photo-based estimate and the concierge (lib/concierge/design.ts).
 */
export function priceScope(
  scope: ScopeLine[],
  sheet: CostItem[],
  opts: { laborRate: number; markupPct: number; supplier: string },
): Pricing {
  const bySku = new Map(sheet.map((i) => [i.sku.toUpperCase(), i]));
  const merged = new Map<string, ScopeLine>();
  const dropped: string[] = [];
  for (const line of scope) {
    const key = String(line.sku || "").toUpperCase().trim();
    const qty = Number(line.qty);
    if (!bySku.has(key) || !Number.isFinite(qty) || qty <= 0) {
      if (key) dropped.push(key);
      continue;
    }
    const prev = merged.get(key);
    merged.set(key, { sku: key, qty: Math.min(MAX_QTY, (prev?.qty ?? 0) + qty), why: prev?.why ?? line.why });
  }

  const lines: PricedLine[] = [];
  for (const line of merged.values()) {
    const item = bySku.get(line.sku)!;
    // Quarter units are as fine as a crew estimates. Any positive quantity bills at
    // least a quarter unit, so a tiny one (0.1 ton) never rounds to a $0 line.
    const qty = Math.max(0.25, Math.round(line.qty * 4) / 4);
    const materials = cents(qty * item.unitCost * (1 + opts.markupPct / 100));
    const laborHours = Math.round(((qty * item.laborMin) / 60) * 100) / 100;
    const labor = cents(laborHours * opts.laborRate);
    lines.push({
      ...(item.allowance && { allowance: true }),
      sku: item.sku, name: item.name, category: item.category, unit: item.unit, qty, unitCost: item.unitCost,
      materials, laborHours, labor, total: cents(materials + labor), why: line.why,
    });
  }
  lines.sort((a, b) => b.total - a.total);

  const materials = cents(lines.reduce((s, l) => s + l.materials, 0));
  const labor = cents(lines.reduce((s, l) => s + l.labor, 0));
  const subtotal = cents(materials + labor);
  // Photos hide things (soil, access, what's behind the wall), so the customer
  // sees a range. The owner confirms a fixed price on site.
  // Range: 10% under to 15% over the computed subtotal, rounded outward to $50 (or $25 for small jobs).
  const step = subtotal >= 2000 ? 50 : 25;
  return {
    ...(lines.some(line => line.allowance) && { provisional: true }),
    lines, materials, labor,
    laborHours: Math.round(lines.reduce((s, l) => s + l.laborHours, 0) * 100) / 100,
    subtotal,
    low: subtotal ? roundTo(subtotal * 0.9, step, "down") : 0,
    high: subtotal ? roundTo(subtotal * 1.15, step, "up") : 0,
    laborRate: opts.laborRate, markupPct: opts.markupPct, supplier: opts.supplier, dropped,
  };
}
