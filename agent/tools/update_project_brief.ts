import { defineTool } from "eve/tools";
import { z } from "zod";
import { PLANNER_SUMMARY_MAX } from "../../lib/planner-brief";

const schema = z.object({
  brief: z.string().trim().min(1).max(PLANNER_SUMMARY_MAX),
});

export default defineTool({
  description: "Draft the visitor-visible project brief from the homeowner's confirmed landscaping preferences. This only returns a suggested summary; it never prices, renders, saves a lead, or sends anything.",
  inputSchema: schema,
  outputSchema: schema,
  execute: ({ brief }) => ({ brief }),
});
