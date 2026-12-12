// WALKTHROUGH: Eve's "new estimate" action. The model sends only a patch (black mulch, roses,
// 400 sq ft). Code applies it to the session's design and re-prices it with the same priceDesign()
// the estimate page uses, so every number Eve says came from the owner's price list, not the model.
import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { CUSTOM_KINDS, type DesignPatch, applyPatch, changedFields, DEFAULT_DESIGN, describeChange, describeDesign, money, priceDesign, AREA_RANGE, EDGE_RANGE, MULCHES, PLANTINGS, STYLES } from "../../lib/concierge/design";
import { popupDesign, popupTenant, requirePopupTenant } from "../lib/popup";

const schema = z.object({
  mulch: z.enum(MULCHES).optional(),
  planting: z.enum(PLANTINGS).optional().describe("hedge = clipped evergreen hedges, roses = shrub roses"),
  color: z.number().int().min(0).max(3).optional().describe("Seasonal flower color: 0 all green, 1 a little, 2 plenty, 3 full"),
  stones: z.number().int().min(1).max(4).optional().describe("Accent stone size: 1 gravel, 2 river rock, 3 cobble, 4 boulders"),
  style: z.enum(STYLES).optional().describe("classic, modern (steel edge, grasses, path lights) or artist (garden art)"),
  area: z.number().min(AREA_RANGE.min).max(AREA_RANGE.max).optional().describe("Bed size in sq ft, only if the homeowner stated it"),
  edge: z.number().min(EDGE_RANGE.min).max(EDGE_RANGE.max).optional().describe("Border/edging length in ft, only if the homeowner stated it"),
  custom: z.array(z.object({
    kind: z.enum(CUSTOM_KINDS),
    label: z.string().trim().min(1).max(60).describe("Short homeowner-facing feature and location, without prices"),
    quantity: z.number().positive().max(400).optional().describe("Both borders in total linear feet, stone in tons, labor in hours, other kinds in individual units. Omit unknown quantities."),
  })).max(6).optional().describe("Full current list of custom allowances. Omit to retain, [] to clear. bedBorder replaces standard edging, treeBorder adds tree rings."),
  reset: z.boolean().optional().describe("true to start over from the default design"),
});

export default defineDynamic((ctx) => popupTenant(ctx.session.auth.current) ? defineTool({
  description: "Change the yard design and get a freshly priced estimate range. Send only the fields the homeowner changed; send no fields to read the current design and price. Use custom for off-sheet requests. Code prices each allowance using comparable rates.",
  label: { start: () => "Updating the design and estimate" },
  inputSchema: schema,
  execute(input, toolCtx) {
    requirePopupTenant(toolCtx.session.auth.current);
    const before = popupDesign.get();
    const { reset, ...patch } = input;
    const after = reset ? { ...DEFAULT_DESIGN } : applyPatch(before, patch as DesignPatch);
    popupDesign.update(() => after);
    const p = priceDesign(after);
    return {
      design: after,
      description: describeDesign(after),
      change: reset ? "I reset the design to the starting bed." : describeChange(before, after),
      changed: changedFields(before, after),
      estimate: {
        low: p.low, high: p.high, provisional: p.provisional, subtotal: p.subtotal, supplier: p.supplier,
        lines: p.lines.map((l) => ({ name: l.name, qty: l.qty, unit: l.unit, total: l.total, allowance: l.allowance, basis: l.allowance ? l.why : undefined })),
      },
    };
  },
  toModelOutput: (o) => ({
    type: "text",
    value: `${o.change} Current design: ${o.description}. Estimate range: ${money(o.estimate.low)} to ${money(o.estimate.high)} (${o.estimate.lines.length} priced lines). ${o.estimate.provisional ? "Include * after the range. Final quote may change. " + o.estimate.lines.filter(l => l.allowance).map(l => l.name + ": " + l.basis).join(" ") : ""} Quote only these figures. The popup already shows the line items.`,
  }),
}) : null);
