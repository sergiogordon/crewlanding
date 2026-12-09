import { createHash } from "node:crypto";
import { renderSignature, type Design } from "./design";

/** Stable identity for the normalized design used to render and price an Eve quote. */
export function eveDesignKey(design: Design): string {
  return createHash("sha256").update(JSON.stringify(renderSignature(design))).digest("hex");
}
