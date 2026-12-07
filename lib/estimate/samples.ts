/**
 * Bundled sample photos so anyone can try the estimate flow without a yard of
 * their own. The example planner yards are fictional before photos; any new
 * "after" is drawn by the image model from the visitor’s choices. A sample with
 * a pre-drawn `after` falls back to it only when no image model is configured.
 *
 * Legacy bundled yard-front.jpg / yard-side.jpg: "1950s Ranch-style House California" by
 * Mcheath at English Wikipedia, public domain, via Wikimedia Commons.
 */

/**
 * The before/after pair behind the hero sliders: the same public-domain house,
 * with an "after" drawn by the live pipeline (scope, render, price) on preview.
 */
export const HERO_SAMPLE = { src: "/samples/hero-before.jpg", after: "/samples/hero-after.jpg" } as const;
/** The exact approved modern-home image pair used on the public assessment deck. */
export const BRAZOS_DEMO_PAIR = {
  src: "https://tlwl0ctbwvs6jtq1.public.blob.vercel-storage.com/leads/t_demo_brazos/m_4f3u1u231i4q6w-BdYm3AwV94D8I44dTY2sgKtb5YeDKW.jpg",
  after: "https://tlwl0ctbwvs6jtq1.public.blob.vercel-storage.com/leads/t_demo_brazos/r_q_0w6a0l5h2t094p_0-uR1V9Y7WtiaMWyIdEGQvC69Na5eoeD.jpg",
} as const;
export const SAMPLE_PHOTOS = {
  landscaping: [
    { key: "traditional-front", src: "/samples/traditional-front.jpg", after: null, label: "Traditional brick home" },
    { key: "modern-front", src: "/samples/modern-front.jpg", after: null, label: "Modern stucco home" },
  ],
  plumbing: [{ key: "water-heater", src: "/samples/water-heater.jpg", after: null, label: "Leaking water heater" }],
  roofing: [{ key: "roof-hail", src: "/samples/roof-hail.jpg", after: null, label: "Missing shingles" }],
  electrical: [{ key: "panel", src: "/samples/panel.jpg", after: null, label: "Older breaker panel" }],
  general: [],
} as const;

type Sample = { key: string; src: string; after: string | null; label: string };
const ALL: readonly Sample[] = Object.values(SAMPLE_PHOTOS).flat();

const AFTER = new Map<string, string>(ALL.flatMap((s) => (s.after ? [[`sample:${s.key}`, s.after] as const] : [])));

export function sampleAfterFor(label: string | null | undefined): string | null {
  return label ? (AFTER.get(label) ?? null) : null;
}

export function isSampleKey(key: string) {
  return key === "yard-front" || key === "yard-side" || ALL.some((s) => s.key === key);
}
