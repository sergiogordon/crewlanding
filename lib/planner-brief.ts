export const PLANNER_BRIEF_MAX = 800;
export const PLANNER_TURN_MAX = 320;
export const PLANNER_SUMMARY_MAX = 240;

const clean = (value: string) => value.replace(/\s+/g, " ").trim();

/** Keep the homeowner's own words, in order; a designer summary never replaces them. */
export function plannerBrief(notes: readonly string[], summary = "", limit = PLANNER_BRIEF_MAX) {
  const kept: string[] = [];
  let remaining = limit;
  for (const note of [...notes].reverse()) {
    const line = clean(note).slice(0, PLANNER_TURN_MAX);
    if (!line) continue;
    if (line.length > remaining) break;
    kept.unshift(line);
    remaining -= line.length + 2;
  }
  const original = kept.join("\n\n");
  if (!original) return "";
  const header = "Designer brief: ";
  const detail = "\n\nHomeowner details (latest changes last):\n";
  const concise = clean(summary).slice(0, PLANNER_SUMMARY_MAX);
  return concise && header.length + concise.length + detail.length + original.length <= limit
    ? header + concise + detail + original
    : original;
}

/** Plain fallback questions; never claim to have seen a photo or made a design. */
export function plannerQuestion(notes: readonly string[], services: readonly string[], photos: number) {
  if (!notes.length) {
    const about = services.length ? ` for ${services.map((service) => service.toLowerCase()).join(" and ")}` : "";
    return photos ? `What would you most like to change in this yard${about}, and what should stay?`
      : `What part of the yard are you working on${about}?`;
  }
  const newest = notes.at(-1) ?? "";
  const story = notes.join(" ");
  if (/\b(tier|tiered|double.?decker|stacked|retaining|stone wall)\b/i.test(newest))
    return "For the stone border, should the tiers wrap the whole garden or just one side? I’ll note the idea for the concept; the crew will confirm how it can be built.";
  if (/\b(keep|leave|preserve|stay|existing)\b/i.test(story) === false)
    return "What should stay untouched: any trees, a walkway, or favorite plants?";
  if (!/\b(color|colour|bloom|flower|evergreen)\b/i.test(story))
    return "Would you rather have color in a particular season, or keep it mostly green year-round?";
  if (!/\b(maintenance|water|budget|cost|easy|drought)\b/i.test(story))
    return "What matters most to you: lower upkeep, more visual impact, or keeping the budget down?";
  return "That gives me a direction. Add anything else you want to change, or generate your concept when you’re ready.";
}
