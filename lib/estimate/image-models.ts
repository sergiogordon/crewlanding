export const DEFAULT_IMAGE_MODEL = "google/gemini-nano-banana-3";

/** Only these model IDs may be supplied by the public demo. */
export const IMAGE_MODELS = [
  { id: DEFAULT_IMAGE_MODEL, label: "Nano Banana 3 (default)", description: "Google’s general-purpose image editor." },
  { id: "openai/gpt-image-2.6-flare", label: "GPT Image 2.6 Flare", description: "OpenAI’s editor, previously used as the default." },
  { id: "google/gemini-nano-banana-2.1", label: "Nano Banana 2.1", description: "Google’s Flash-tier alternative for image edits." },
  { id: "spacexai/grok-imagine-image-2.0", label: "Grok Imagine Image 2.0", description: "SpaceXAI’s editor for changes to a specific part of a photo." },
] as const;

export type ImageModel = (typeof IMAGE_MODELS)[number]["id"];
export const IMAGE_MODEL_IDS = IMAGE_MODELS.map(({ id }) => id);

export function isImageModel(value: unknown): value is ImageModel {
  return IMAGE_MODELS.some(({ id }) => id === value);
}

/** Keep the picker on the public landscaping pilot, not on customer sites. */
export function hasImageModelPicker(tenantId: string): boolean {
  return tenantId === "t_demo_brazos";
}

/** Explicit comparisons must use the requested model or report no image. */
export function imageModelChain(selected: ImageModel | undefined, automatic: readonly string[]): readonly string[] {
  return selected ? [selected] : automatic;
}
