/**
 * Bundled sample photos so anyone can try the estimate flow without a yard of
 * their own. Each "before" has a pre-drawn "after" used only when no image
 * model is configured; with AI Gateway available the after is drawn live.
 */
export const SAMPLE_PHOTOS = {
  landscaping: [
    { key: "yard-front", src: "/samples/yard-front.jpg", after: "/samples/yard-front-after.jpg", label: "Front yard, bare beds" },
    { key: "yard-side", src: "/samples/yard-side.jpg", after: "/samples/yard-side-after.jpg", label: "Side yard, patchy lawn" },
  ],
  plumbing: [{ key: "water-heater", src: "/samples/water-heater.jpg", after: null, label: "Leaking water heater" }],
  roofing: [{ key: "roof-hail", src: "/samples/roof-hail.jpg", after: null, label: "Missing shingles" }],
  electrical: [{ key: "panel", src: "/samples/panel.jpg", after: null, label: "Older breaker panel" }],
  general: [],
} as const;

const AFTER = new Map<string, string>(
  Object.values(SAMPLE_PHOTOS).flat().filter((s) => s.after).map((s) => [`sample:${s.key}`, s.after as string]),
);

export function sampleAfterFor(label: string | null | undefined): string | null {
  return label ? (AFTER.get(label) ?? null) : null;
}

export function isSampleKey(key: string) {
  return Object.values(SAMPLE_PHOTOS).flat().some((s) => s.key === key);
}
