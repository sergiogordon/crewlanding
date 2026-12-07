import type { Design } from "@/lib/concierge/design";
import type { Pricing } from "@/lib/estimate/pricing";

export type RevisionRenderStatus = "pending" | "ready" | "unavailable" | "no_photo";

export type EstimateRevision = {
  id: string;
  createdAt: string;
  design: Design;
  pricing: Pricing;
  render: { status: RevisionRenderStatus; url: string | null; reason: string | null };
};

export type EstimateRevisionHistory = {
  baseDesign: Design | null;
  revisions: EstimateRevision[];
};
