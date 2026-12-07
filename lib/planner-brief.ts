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

const FOUNDATIONS = {
  mulch: {
    label: "Mulch choices",
    question: "For the beds, would you prefer black mulch for contrast, natural brown mulch for a softer look, or help choosing?",
    answers: [
      { label: "Black mulch", text: "I prefer black mulch for contrast." },
      { label: "Natural brown mulch", text: "I prefer natural brown mulch." },
      { label: "Help me choose", text: "I have no mulch preference. Please recommend what fits the yard." },
    ],
  },
  planting: {
    label: "Planting choices",
    question: "What sounds best for the plants: bright seasonal flowers, native plants that need less water, or a mix of both?",
    answers: [
      { label: "Seasonal color", text: "I’d like bright seasonal flowers and more color." },
      { label: "Native & low-water", text: "I’d like native plants that need less water." },
      { label: "A mix of both", text: "I’d like a mix of colorful flowers and native, low-water plants." },
      { label: "Help me choose plants", text: "I have no planting preference. Please recommend options that fit the yard." },
    ],
  },
} as const;

/** Offer choices only for a foundational preference the visitor hasn't addressed. */
export function plannerFoundation(notes: readonly string[]) {
  const story = notes.join(" ");
  if (!/\b(mulch|bark chips?|ground cover instead)\b/i.test(story)) return FOUNDATIONS.mulch;
  if (!/\b(planting preference|plants?|flowers?|native|low[- ]water|drought|seasonal color|evergreen|pollinator|blooms?|colorful|colourful)\b/i.test(story)) return FOUNDATIONS.planting;
  return null;
}

/** Plain fallback questions; never claim to have seen a photo or made a design. */
export function plannerQuestion(notes: readonly string[]) {
  const newest = notes.at(-1) ?? "";
  const story = notes.join(" ");
  if (/\b(tier|tiered|double.?decker|stacked|retaining|stone wall)\b/i.test(newest))
    return "For the stone border, should the tiers wrap the whole garden or just one side? I’ll note the idea for the concept; the crew will confirm how it can be built.";
  const foundation = plannerFoundation(notes);
  if (foundation) return foundation.question;
  if (!/\b(keep|leave|preserve|stay|existing)\b/i.test(story))
    return "What should stay untouched: any trees, a walkway, or favorite plants?";
  if (!/\b(maintenance|water|budget|cost|easy|drought)\b/i.test(story))
    return "What matters most to you: lower upkeep, more visual impact, or keeping the budget down?";
  return "That gives me a direction. Add anything else you want to change, or generate your concept when you’re ready.";
}
