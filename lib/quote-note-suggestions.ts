type Prompt = { text: string; topic: RegExp; covered: RegExp };

// Local suggestions are only examples. They don't send the draft to another service
// or change the requested scope unless the visitor accepts one.
const prompts: readonly Prompt[] = [
  { text: "Please quote fresh mulch and a clean edge around the front flower beds.", topic: /\b(mulch|flower beds?|garden beds?|planting|garden)\b/i, covered: /\b(mulch|flower beds?|garden beds?)\b/i },
  { text: "Suggest low-water plants that add color through the seasons.", topic: /\b(mulch|flower beds?|garden beds?|planting|garden|plants?|native)\b/i, covered: /\b(low.water|drought.tolerant|seasonal color)\b/i },
  { text: "Please include mowing, edging, and cleanup for the front and back lawns.", topic: /\b(mow\w*|lawn\w*|grass|turf)\b/i, covered: /\b(mow\w*|lawn care)\b/i },
  { text: "Please show the price per visit and how often you recommend mowing.", topic: /\b(mow\w*|lawn\w*|grass|turf)\b/i, covered: /\b(per visit|frequency|how often|every week)\b/i },
  { text: "Check the sprinkler coverage and quote repairs for any broken heads.", topic: /\b(irrigation|sprinklers?|drip|watering)\b/i, covered: /\b(sprinkler coverage|broken heads?|irrigation repair)\b/i },
  { text: "Let me know if drip irrigation would work better around the new plants.", topic: /\b(irrigation|sprinklers?|drip)\b/i, covered: /\bdrip\b/i },
  { text: "Please trim back the overgrown trees and shrubs and include hauling away the trimmings.", topic: /\b(trees?|shrubs?|trim\w*|prun\w*|hedges?)\b/i, covered: /\b(trim\w*|prun\w*|haul\w*)\b/i },
  { text: "Point out which plants can be kept and which might need replacing.", topic: /\b(trees?|shrubs?|trim\w*|prun\w*|hedges?|plants?|mulch)\b/i, covered: /\b(kept|keep|replac\w*)\b/i },
  { text: "Show me a simple option and a more complete refresh so I can compare.", topic: /\b(options?|budget|refresh|compare|curb appeal|design)\b/i, covered: /\b(compare|more complete|two options)\b/i },
  { text: "Flag anything that needs an in-person visit before you can price it.", topic: /\b(visit|access|slope|grade|drainage)\b/i, covered: /\b(in.person|site visit|on.site)\b/i },
  { text: "Start with the areas that need the most attention and suggest what can wait.", topic: /\b(priorit\w*|budget|stages?|phases?|wait)\b/i, covered: /\b(what can wait|priorit\w*|phases?)\b/i },
];

export function appendQuoteNote(note: string, suggestion: string): string {
  // Preserve every character the visitor typed, including spaces and partial sentences.
  return note.length ? note + (/\n$/.test(note) ? "" : "\n") + suggestion : suggestion;
}

export function nextQuoteNoteSuggestion(note: string, services: readonly string[], maxLength: number): string | null {
  const selected = services.join(" ");
  const ordered = prompts.map((prompt, index) => ({ prompt, index, score:
    // Words in a note carry more weight than the initial service selections.
    (prompt.topic.test(note) ? 3 : 0) + (prompt.topic.test(selected) ? 2 : 0),
  })).sort((a, b) => b.score - a.score || a.index - b.index);
  // With no relevant topic yet, start with a broadly useful suggestion.
  const generic = prompts.slice(8);
  const candidates = [...new Set([...ordered.filter(({ score }) => score > 0).map(({ prompt }) => prompt), ...generic])];
  return candidates.find(({ text, covered }) =>
    !covered.test(note) && !note.toLowerCase().includes(text.toLowerCase()) &&
    appendQuoteNote(note, text).length <= maxLength,
  )?.text ?? null;
}

/** A bounded shortcut: normal Tab leaves even if there is still a suggestion to click. */
export const MAX_CONSECUTIVE_NOTE_TABS = 3;
