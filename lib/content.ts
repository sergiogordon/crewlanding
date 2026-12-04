import { z } from "zod";

export const ICONS = [
  "leaf", "sprout", "trees", "shovel", "droplets", "wrench", "hammer", "home", "shield",
  "sparkles", "sun", "snowflake", "truck", "flame", "zap", "paintbrush", "ruler", "calendar",
] as const;

/**
 * What the AI is allowed to produce. Facts the business must own (phone, hours,
 * service area, license numbers, prices) are NOT in this schema: they come from
 * the owner's answers, so the model cannot invent them.
 */
export const SiteContentSchema = z.object({
  headline: z.string().min(8).max(80).describe("Hero headline, plain and specific to the trade and area"),
  subhead: z.string().min(20).max(220).describe("One or two sentences under the headline"),
  services: z
    .array(
      z.object({
        name: z.string().min(3).max(40),
        description: z.string().min(20).max(180),
        icon: z.enum(ICONS),
      }),
    )
    .min(3)
    .max(6),
  differentiators: z.array(z.string().min(8).max(90)).min(3).max(4).describe("Short reasons to choose them, from the owner's answers only"),
  about: z.object({
    heading: z.string().min(5).max(60),
    body: z.string().min(60).max(600),
  }),
  faq: z
    .array(z.object({ q: z.string().min(8).max(120), a: z.string().min(20).max(320) }))
    .min(3)
    .max(5),
  cta: z.object({
    heading: z.string().min(5).max(60),
    body: z.string().min(10).max(200),
    button: z.string().min(3).max(28),
  }),
  seo: z.object({
    title: z.string().min(10).max(70),
    description: z.string().min(40).max(160),
  }),
});

export type SiteContent = z.infer<typeof SiteContentSchema>;

export const OnboardingSchema = z.object({
  businessName: z.string().trim().min(2).max(60),
  trade: z.string().trim().min(2).max(40),
  serviceArea: z.string().trim().min(2).max(80),
  services: z.string().trim().min(3).max(300),
  difference: z.string().trim().min(3).max(300),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9()+.\-\s]{7,20}$/, "Enter a phone number"),
  hours: z.string().trim().max(60).optional().default("Mon–Sat, 7am–6pm"),
  email: z.string().trim().email().max(120).optional().or(z.literal("")),
});
export type OnboardingAnswers = z.infer<typeof OnboardingSchema>;

const ICON_HINTS: [RegExp, (typeof ICONS)[number]][] = [
  [/mow|lawn|grass|turf|sod/i, "leaf"],
  [/plant|garden|flower|bed/i, "sprout"],
  [/tree|trim|prun/i, "trees"],
  [/irrigat|sprinkler|water|drain|pipe|leak|plumb/i, "droplets"],
  [/repair|fix|install/i, "wrench"],
  [/roof|gutter|siding/i, "home"],
  [/clean|wash/i, "sparkles"],
  [/heat|furnace|hvac|ac\b|air/i, "snowflake"],
  [/electric|wiring|panel/i, "zap"],
  [/paint/i, "paintbrush"],
  [/hardscape|patio|stone|concrete|build|fence|deck/i, "hammer"],
  [/haul|remov|deliver/i, "truck"],
  [/inspect|warrant|insur/i, "shield"],
  [/season|schedul|mainten/i, "calendar"],
];

function iconFor(name: string): (typeof ICONS)[number] {
  return ICON_HINTS.find(([re]) => re.test(name))?.[1] ?? "wrench";
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Deterministic fallback used when every model fails or times out. */
export function templateContent(a: OnboardingAnswers): SiteContent {
  const services = a.services
    .split(/[,\n;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);
  while (services.length < 3) services.push(["Free estimates", "Seasonal maintenance", "Repairs"][services.length]);
  const diffs = a.difference
    .split(/[.\n;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8)
    .slice(0, 4);
  while (diffs.length < 3)
    diffs.push(["Locally owned and operated", "Clear quotes before work starts", "We show up when we say we will"][diffs.length]);
  const trade = a.trade.toLowerCase();
  return {
    headline: `${cap(trade)} in ${a.serviceArea}`.slice(0, 80),
    subhead: `${a.businessName} helps homeowners across ${a.serviceArea} with ${services
      .slice(0, 3)
      .map((s) => s.toLowerCase())
      .join(", ")}. Request a free quote and we'll call you back.`.slice(0, 220),
    services: services.map((name) => ({
      name: cap(name).slice(0, 40),
      description: `${cap(name)} done right by the ${a.businessName} crew, with a clear quote up front.`.slice(0, 180),
      icon: iconFor(name),
    })),
    differentiators: diffs.map((d) => cap(d).slice(0, 90)),
    about: {
      heading: `About ${a.businessName}`.slice(0, 60),
      body: `${a.businessName} is a local ${trade} business serving ${a.serviceArea}. ${cap(a.difference)}`.slice(0, 600),
    },
    faq: [
      { q: "What areas do you serve?", a: `We work across ${a.serviceArea}. Not sure if you're in range? Send a quote request and we'll let you know.` },
      { q: "How do I get a quote?", a: "Fill out the quote form on this page or call us. We follow up quickly, usually the same day." },
      { q: "Do you offer free estimates?", a: "Yes. Tell us about the job and we'll get back to you with next steps and a quote." },
    ],
    cta: { heading: "Get your free quote", body: `Tell us about your project and ${a.businessName} will reach out.`.slice(0, 200), button: "Request a quote" },
    seo: {
      title: `${a.businessName} | ${cap(trade)} in ${a.serviceArea}`.slice(0, 70),
      description: `${a.businessName} offers ${services.slice(0, 3).join(", ").toLowerCase()} in ${a.serviceArea}. Request a free quote today.`
        .padEnd(40, ".")
        .slice(0, 160),
    },
  };
}

export const ACCENTS = {
  forest: { name: "Forest", hex: "#166534", soft: "#dcfce7", ink: "#052e16" },
  ocean: { name: "Ocean", hex: "#0e5aa7", soft: "#dbeafe", ink: "#082f49" },
  clay: { name: "Clay", hex: "#b45309", soft: "#fef3c7", ink: "#451a03" },
  slate: { name: "Slate", hex: "#334155", soft: "#e2e8f0", ink: "#0f172a" },
  berry: { name: "Berry", hex: "#9d174d", soft: "#fce7f3", ink: "#500724" },
} as const;
export type AccentKey = keyof typeof ACCENTS;
export function accentOf(key: string | null | undefined) {
  return ACCENTS[(key as AccentKey) in ACCENTS ? (key as AccentKey) : "forest"];
}
