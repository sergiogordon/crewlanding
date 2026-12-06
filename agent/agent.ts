import { defineAgent } from "eve";

// A small, fast model is enough: it only turns a sentence into a design patch.
export default defineAgent({
  model: "anthropic/claude-haiku-5.5",
});
