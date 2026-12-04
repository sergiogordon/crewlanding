import { z } from "zod";
import type { Pricing } from "./pricing";

/** What the vision model may say about a lead. Prices are deliberately absent. */
export function draftSchema(skus: string[]) {
  return z.object({
    usable: z.boolean().describe("true if the photos (or the description) show enough to scope a first estimate"),
    summary: z.string().min(20).max(420).describe("Two or three plain sentences to the homeowner about what you see"),
    observations: z.array(z.string().min(6).max(140)).min(2).max(5).describe("Specific things visible in the photos"),
    concept: z.object({
      title: z.string().min(4).max(60),
      description: z.string().min(30).max(420).describe("The plan in plain words: what gets built, planted, repaired or replaced"),
    }),
    scope: z
      .array(z.object({
        sku: z.enum(skus as [string, ...string[]]),
        qty: z.number().positive().max(400),
        why: z.string().min(4).max(120).describe("Why this line and how the quantity was estimated"),
      }))
      .min(1)
      .max(10),
    assumptions: z.array(z.string().min(6).max(140)).min(1).max(4).describe("What you assumed that a site visit will confirm"),
    renderPrompt: z.string().max(700).describe("For yard photos: a precise instruction for redrawing the same photo with the finished design. Empty for repairs."),
    confidence: z.enum(["low", "medium", "high"]),
  });
}

export type EstimateDraft = z.infer<ReturnType<typeof draftSchema>>;

export type EstimateStage = "received" | "reading" | "drawing" | "pricing" | "sent" | "failed";

export type MediaItem = { id: string; kind: "photo" | "render"; url: string; label: string | null };

/** Everything the customer estimate page and the dashboard need, in one shape. */
export type EstimateView = {
  quoteId: string;
  token: string;
  stage: EstimateStage;
  createdAt: string;
  sentAt: string | null;
  acceptedAt: string | null;
  elapsedMs: number | null;
  customer: { name: string; service: string | null; message: string | null };
  business: { name: string; phone: string; area: string; trade: string; treatment: string; visual: boolean };
  photos: MediaItem[];
  renders: MediaItem[];
  draft: EstimateDraft | null;
  pricing: Pricing | null;
  source: "ai" | "template" | null;
  model: string | null;
  renderModel: string | null;
  steps: { type: string; at: string; detail: string | null }[];
};
