import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { PLANNER_SUMMARY_MAX } from "../../lib/planner-brief";
import { popupTenant } from "../lib/popup";

const schema = z.object({
  brief: z.string().trim().min(1).max(PLANNER_SUMMARY_MAX),
});

// The inline planner's only tool. The Eve popup uses update_design instead, so it is hidden there.
export default defineDynamic((ctx) => popupTenant(ctx.session.auth.current) ? null : defineTool({
  description: "Draft the internal project brief from the homeowner's confirmed landscaping preferences. This only returns a suggested summary; it never prices, renders, saves a lead, or sends anything.",
  inputSchema: schema,
  outputSchema: schema,
  execute: ({ brief }) => ({ brief }),
}));
