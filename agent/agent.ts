// WALKTHROUGH: the Eve agent behind the Designer Concierge.
// Eve discovers everything under agent/: this file (model), instructions.md
// (persona and rules), tools/update_design.ts (the only thing it can do) and
// channels/eve.ts (who may talk to it). The browser side is
// components/concierge/designer-concierge.tsx.
import { defineAgent } from "eve";

// A small, fast model is enough: it only turns a sentence into a design patch.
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
