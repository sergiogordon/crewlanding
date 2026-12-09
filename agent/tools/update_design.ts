// WALKTHROUGH: Eve's "new estimate" action. The model sends only a patch (black mulch, roses,
// 400 sq ft). Code applies it to the session's design and re-prices it with the same priceDesign()
// the estimate page uses, so every number Eve says came from the owner's price list, not the model.
import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { type DesignPatch, applyPatch, changedFields, DEFAULT_DESIGN, describeChange, describeDesign, money, priceDesign, AREA_RANGE, EDGE_RANGE, MULCHES, PLANTINGS, STYLES } from "../../lib/concierge/design";
import { popupDesign, popupTenant, requirePopupTenant } from "../lib/popup";

const schema = z.object({
  mulch: z.enum(MULCHES).optional(),
  planting: z.enum(PLANTINGS).optional().describe("hedge = clipped evergreen hedges, roses = shrub roses"),
  color: z.number().int().min(0).max(3).optional().describe("Seasonal flower color: 0 all green, 1 a little, 2 plenty, 3 full"),
  stones: z.number().int().min(1).max(4).optional().describe("Accent stone size: 1 gravel, 2 river rock, 3 cobble, 4 boulders"),
  style: z.enum(STYLES).optional().describe("classic, modern (steel edge, grasses, path lights) or artist (garden art)"),
  area: z.number().min(AREA_RANGE.min).max(AREA_RANGE.max).optional().describe("Bed size in sq ft, only if the homeowner stated it"),
  edge: z.number().min(EDGE_RANGE.min).max(EDGE_RANGE.max).optional().describe("Border/edging length in ft, only if the homeowner stated it"),
  reset: z.boolean().optional().describe("true to start over from the default design"),
});

export default defineDynamic((ctx) => popupTenant(ctx.session.auth.current) ? defineTool({
  description: "Change the yard design and get a freshly priced estimate range. Send only the fields the homeowner changed; send no fields to read the current design and price. Prices come from the business's price list, never from you.",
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
        low: p.low, high: p.high, subtotal: p.subtotal, supplier: p.supplier,
        lines: p.lines.map((l) => ({ name: l.name, qty: l.qty, unit: l.unit, total: l.total })),
      },
    };
  },
  toModelOutput: (o) => ({
    type: "text",
    value: `${o.change} Current design: ${o.description}. Estimate range: ${money(o.estimate.low)} to ${money(o.estimate.high)} (${o.estimate.lines.length} priced lines). Quote only these figures. The popup already shows the line items.`,
  }),
}) : null);
