import { query, newId } from "@/lib/db";
import { treatmentFor, tradeProfile, type Treatment } from "@/lib/trades";
import type { CostItem } from "./pricing";

/**
 * Starter cost sheets per trade. Every price is a made-up sample, shaped like a
 * supplier's price list plus the owner's own labor minutes per unit. A real
 * owner replaces these with their numbers on the Cost sheet tab (or pastes CSV).
 */
type Row = [sku: string, name: string, category: string, unit: string, unitCost: number, laborMin: number];

const LANDSCAPING: Row[] = [
  ["BED-PREP", "Bed prep and weed removal", "Labor", "100 sq ft", 0, 60],
  ["MULCH-HW", "Hardwood mulch, 3 in deep", "Mulch & soil", "cu yd", 34, 35],
  ["MULCH-CEDAR", "Cedar mulch, 3 in deep", "Mulch & soil", "cu yd", 42, 35],
  ["SOIL-BED", "Garden bed soil mix", "Mulch & soil", "cu yd", 46, 40],
  ["COMPOST", "Compost top-dressing", "Mulch & soil", "cu yd", 38, 30],
  ["SOD-STAUG", "St. Augustine sod (450 sq ft pallet)", "Turf", "pallet", 285, 240],
  ["SOD-BERM", "Bermuda sod (450 sq ft pallet)", "Turf", "pallet", 215, 240],
  ["ROCK-RIVER", "River rock, 1 to 2 in", "Stone", "ton", 96, 90],
  ["GRANITE-DG", "Decomposed granite", "Stone", "ton", 68, 75],
  ["FLAG-OK", "Oklahoma flagstone path (about 100 sq ft per ton)", "Stone", "ton", 320, 420],
  ["EDGE-STEEL", "Steel edging, 4 in", "Edging", "10 ft", 29, 20],
  ["EDGE-STONE", "Chopped limestone edging", "Edging", "lin ft", 6.5, 8],
  ["PLANT-1G", "Perennial or groundcover, 1 gal", "Plants", "each", 8.5, 6],
  ["PLANT-3G", "Shrub, 3 gal", "Plants", "each", 24, 12],
  ["PLANT-5G", "Shrub or ornamental grass, 5 gal", "Plants", "each", 38, 18],
  ["TREE-15G", "Tree, 15 gal", "Plants", "each", 145, 60],
  ["TREE-30G", "Tree, 30 gal", "Plants", "each", 310, 120],
  ["DRIP-ZONE", "Drip irrigation zone kit", "Irrigation", "zone", 165, 150],
  ["IRR-HEAD", "Sprinkler head replacement", "Irrigation", "each", 14, 20],
  ["FABRIC", "Weed barrier fabric", "Mulch & soil", "100 sq ft", 18, 15],
  ["LIGHT-PATH", "Low-voltage path light", "Lighting", "each", 42, 25],
  ["TRIM-HR", "Tree and shrub trimming", "Labor", "hour", 0, 60],
  ["MOW-VISIT", "Mowing visit, up to half an acre", "Labor", "visit", 0, 50],
  ["HAUL", "Haul-off and dump fee", "Labor", "load", 85, 45],
];

const PLUMBING: Row[] = [
  ["SERVICE-CALL", "Diagnostic visit", "Labor", "visit", 0, 45],
  ["WH-40G", "Tank water heater, 40 gal", "Water heaters", "each", 640, 180],
  ["WH-50G", "Tank water heater, 50 gal", "Water heaters", "each", 780, 180],
  ["WH-TANKLESS", "Tankless water heater", "Water heaters", "each", 1450, 300],
  ["WH-KIT", "Install kit: flex lines, valve, pan", "Water heaters", "each", 95, 20],
  ["WH-HAUL", "Old heater haul-away", "Water heaters", "each", 35, 20],
  ["LEAK-REPAIR", "Leak repair, accessible line", "Repairs", "each", 35, 90],
  ["PEX-10", "PEX repipe", "Repairs", "10 ft", 14, 45],
  ["VALVE-SHUT", "Shut-off valve", "Repairs", "each", 16, 25],
  ["DRAIN-CLEAR", "Drain clearing, cable", "Drains", "each", 0, 75],
  ["CAM-INSPECT", "Camera inspection", "Drains", "each", 0, 60],
  ["FAUCET", "Faucet, mid-range", "Fixtures", "each", 140, 60],
  ["TOILET", "Toilet, standard", "Fixtures", "each", 210, 90],
  ["DISPOSAL", "Garbage disposal, 1/2 HP", "Fixtures", "each", 125, 60],
];

const ROOFING: Row[] = [
  ["INSPECT", "Roof inspection with photos", "Labor", "each", 0, 60],
  ["TARP", "Emergency tarp", "Repairs", "each", 60, 60],
  ["SHINGLE-REPAIR", "Shingle repair, up to 10 shingles", "Repairs", "each", 45, 75],
  ["FLASH", "Flashing repair or pipe boot", "Repairs", "each", 45, 40],
  ["TEAROFF", "Tear-off and disposal", "Replacement", "square", 22, 60],
  ["UNDERLAY", "Synthetic underlayment", "Replacement", "square", 28, 20],
  ["ROOF-SQ", "Architectural shingles", "Replacement", "square", 135, 150],
  ["RIDGE", "Ridge cap", "Replacement", "10 ft", 32, 15],
  ["VENT", "Roof vent", "Replacement", "each", 48, 30],
  ["GUTTER", "Seamless gutter", "Gutters", "lin ft", 6, 6],
];

const ELECTRICAL: Row[] = [
  ["TROUBLE-HR", "Troubleshooting", "Labor", "hour", 0, 60],
  ["PERMIT", "Permit and inspection", "Admin", "each", 150, 30],
  ["PANEL-200", "200 amp panel upgrade", "Panels", "each", 780, 480],
  ["BREAKER", "Breaker", "Panels", "each", 18, 20],
  ["EV-L2", "Level 2 EV charger circuit and install", "EV", "each", 520, 240],
  ["WIRE-10", "Circuit run", "EV", "10 ft", 22, 20],
  ["OUTLET-GFCI", "GFCI outlet", "Devices", "each", 24, 30],
  ["LIGHT-CAN", "Recessed light", "Devices", "each", 22, 30],
  ["FAN", "Ceiling fan install, customer supplied", "Devices", "each", 0, 75],
];

const GENERAL: Row[] = [
  ["SERVICE-CALL", "Site visit", "Labor", "visit", 0, 45],
  ["LABOR-HR", "Labor", "Labor", "hour", 0, 60],
  ["MATERIALS", "Materials allowance", "Materials", "$100", 100, 0],
  ["HAUL", "Haul-off", "Labor", "load", 85, 45],
];

const SHEETS: Record<Treatment, Row[]> = { landscaping: LANDSCAPING, plumbing: PLUMBING, roofing: ROOFING, electrical: ELECTRICAL, general: GENERAL };

export function defaultSheet(treatment: Treatment): CostItem[] {
  return SHEETS[treatment].map(([sku, name, category, unit, unitCost, laborMin]) => ({ sku, name, category, unit, unitCost, laborMin }));
}

type TenantPricing = { id: string; trade: string; business_name: string; labor_rate: number | string; markup_pct: number | string; supplier_name: string | null; pricing_saved_at?: string | null };

export type TenantCostSheet = { items: CostItem[]; laborRate: number; markupPct: number; supplier: string; treatment: Treatment };

/**
 * The owner's cost sheet. A tenant that has never opened the tab gets its
 * trade's starter sheet copied in on first use, so there is always something to
 * price from and the owner edits real rows rather than a hidden default.
 */
type SnapshotRow = {
  labor_rate: string | number; markup_pct: string | number; supplier_name: string | null; pricing_saved_at: string | null;
  items: { sku: string; name: string; category: string; unit: string; unit_cost: string | number; labor_min: string | number }[] | string;
};

/**
 * Rates and price list in ONE statement, so they always come from the same
 * committed version of the sheet. Reading the rates from an earlier tenant query
 * could pair an old crew rate with new labor minutes.
 */
async function readSheet(tenantId: string): Promise<SnapshotRow | null> {
  const rows = await query<SnapshotRow>(
    `select t.labor_rate, t.markup_pct, t.supplier_name, t.pricing_saved_at,
            coalesce((select json_agg(json_build_object('sku', c.sku, 'name', c.name, 'category', c.category, 'unit', c.unit,
                                                        'unit_cost', c.unit_cost, 'labor_min', c.labor_min) order by c.sort, c.sku)
                        from cost_items c where c.tenant_id = t.id), '[]'::json) as items
       from tenants t where t.id = $1`,
    [tenantId],
  );
  return rows[0] ?? null;
}

export async function costSheetFor(t: TenantPricing): Promise<TenantCostSheet> {
  const treatment = treatmentFor(t);
  const profile = tradeProfile(treatment);
  let snap = await readSheet(t.id);
  const itemsOf = (s: SnapshotRow | null) => (s ? (typeof s.items === "string" ? JSON.parse(s.items) : s.items) as Exclude<SnapshotRow["items"], string> : []);
  if (itemsOf(snap).length === 0) {
    // The whole starter list goes in as one statement, so a concurrent reader
    // sees either no rows (and seeds too, harmlessly: on conflict do nothing)
    // or all of them, never a half-written sheet.
    const items = defaultSheet(treatment).map((it, i) => ({
      id: newId("ci"), sku: it.sku, name: it.name, category: it.category, unit: it.unit, unit_cost: it.unitCost, labor_min: it.laborMin, sort: i,
    }));
    await query(
      `insert into cost_items (id, tenant_id, sku, name, category, unit, unit_cost, labor_min, sort)
       select id, $1, sku, name, category, unit, unit_cost, labor_min, sort
         from jsonb_to_recordset($2::jsonb)
           as x(id text, sku text, name text, category text, unit text, unit_cost numeric, labor_min numeric, sort integer)
       on conflict (tenant_id, sku) do nothing`,
      [t.id, JSON.stringify(items)],
    );
    snap = await readSheet(t.id);
  }
  const rows = itemsOf(snap);
  return {
    items: rows.map((r) => ({ sku: r.sku, name: r.name, category: r.category, unit: r.unit, unitCost: Number(r.unit_cost), laborMin: Number(r.labor_min) })),
    // Once the owner has saved rates, use them exactly as saved, including a 0% markup.
    // Before that, the trade's starter rates apply.
    laborRate: snap?.pricing_saved_at ? Number(snap.labor_rate) : profile.laborRate,
    markupPct: snap?.pricing_saved_at ? Number(snap.markup_pct) : profile.markupPct,
    supplier: snap?.supplier_name || profile.supplier,
    treatment,
  };
}
