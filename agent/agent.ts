// WALKTHROUGH: the Eve agent behind the Designer Concierge and the Eve popup.
// Eve discovers everything under agent/: this file (model), instructions/ (planner.ts for the
// inline concierge, popup.ts for the popup), tools/ (update_project_brief for the concierge;
// update_design, render_concept and submit_quote for the popup, see lib/popup.ts) and
// channels/eve.ts (who may talk to it). The browser sides are
// components/quote/planner-concierge.tsx and components/eve/eve-popup.tsx.
import { defineAgent } from "eve";

// A small, fast model is enough: it asks a focused follow-up and summarizes the confirmed choices.
// Resilience: if the primary model errors or is overloaded, AI Gateway retries the same
// request on these models in order (the same fallback chain the estimate and site-draft
// calls use). If every model fails, the page's own offline helper takes over.
const terraPreview = process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "test/terra-preview-20261210";

export default defineAgent({
  model: terraPreview ? "openai/gpt-6.1-terra" : "anthropic/claude-haiku-5.5",
  modelOptions: {
    providerOptions: {
      gateway: { models: terraPreview ? [] : ["openai/gpt-5-mini", "deepseek/deepseek-v4-flash"] },
    },
  },
});
