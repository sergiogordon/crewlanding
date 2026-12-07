// WALKTHROUGH: the Eve agent behind the Designer Concierge.
// Eve discovers everything under agent/: this file (model), instructions.md
// (persona and rules), tools/update_design.ts (the only thing it can do) and
// channels/eve.ts (who may talk to it). The browser side is
// components/concierge/designer-concierge.tsx.
import { defineAgent } from "eve";

// A small, fast model is enough: it only turns a sentence into a design patch.
export default defineAgent({
  model: "anthropic/claude-haiku-5.5",
});
