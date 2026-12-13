// WALKTHROUGH: the Eve agent behind the Designer Concierge and the Eve popup.
// Eve discovers everything under agent/: this file (model), instructions/ (planner.ts for the
// inline concierge, designer.ts for the public workspace), tools/ (update_project_brief for the concierge;
// update_design, render_concept and submit_quote for the popup, see lib/popup.ts) and
// channels/eve.ts (who may talk to it). The browser sides are
// components/quote/planner-concierge.tsx and components/eve/eve-popup.tsx.
import { defineAgent } from "eve";

// A small, fast model is enough: it asks a focused follow-up and summarizes the confirmed choices.
// Resilience: if the primary model errors or is overloaded, AI Gateway retries the same
// request on these models in order (the same fallback chain the estimate and site-draft
// calls use). If every model fails, the page's own offline helper takes over.
export default defineAgent({
  model: "anthropic/claude-haiku-5.5",
  modelOptions: {
    providerOptions: {
      gateway: { models: ["openai/gpt-5-mini", "deepseek/deepseek-v4-flash"] },
    },
  },
});
