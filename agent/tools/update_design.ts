// WALKTHROUGH: the agent's single tool, and the key design decision. The model
// never writes a price or a design directly: it can only propose a *patch*
// (a few validated fields). cleanPatch/applyPatch (lib/concierge/design.ts)
// drop anything invalid, so a bad model answer changes nothing. The page then
// reads this tool's result and reprices locally with priceDesign().
import { defineTool } from "eve/tools";
import { z } from "zod";
import { applyPatch, cleanPatch, DEFAULT_DESIGN, describeChange, describeDesign, type Design } from "../../lib/concierge/design";

export default defineTool({
  description:
    "Change the homeowner's landscape design. Pass only the fields that change. The preview and the quote on the page update from this call; it returns the design so relative asks ('more color') can build on it.",
  inputSchema: z.object({
    mulch: z.enum(["hardwood", "cedar", "black"]).optional(),
    planting: z.enum(["hedge", "roses"]).optional().describe("What lines the front of the bed."),
    color: z.number().int().min(0).max(3).optional().describe("Seasonal color: 0 green only, 3 full color."),
    stones: z.number().int().min(1).max(4).optional().describe("Stone scale: 1 gravel, 2 river rock, 3 cobble, 4 boulders."),
    style: z.enum(["classic", "modern", "artist"]).optional(),
    current: z
      .object({
        mulch: z.string(), planting: z.string(), color: z.number(), stones: z.number(), style: z.string(),
      })
      .optional()
      .describe("The design before this change, from the previous call. Omit on the first call."),
  }),
  async execute({ current, ...patch }) {
    // The agent is stateless between turns, so the client sends the design as it
    // stands ("current"). That lets relative asks ("more color") build on it.
    // Both sides are cleaned: `current` and `patch` come from model output.
    const before: Design = applyPatch(DEFAULT_DESIGN, cleanPatch(current));
    const after = applyPatch(before, cleanPatch(patch));
    return { patch: cleanPatch(patch), design: after, summary: describeChange(before, after), now: describeDesign(after) };
  },
});
