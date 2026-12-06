/**
 * Server-side checks for public photo uploads. The browser resizes photos before sending,
 * but nothing the browser says is trusted: type, size and the actual bytes are checked here.
 */
export const UPLOAD_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
export const UPLOAD_MAX_BYTES = 3 * 1024 * 1024;
export const UPLOAD_MIN_BYTES = 200;
/** Photos a visitor can attach to one quote (also enforced by /api/quote's mediaIds cap). */
export const MAX_PHOTOS_PER_QUOTE = 4;
/** Unattached uploads one business may collect in UNATTACHED_WINDOW_MIN before new ones are refused. */
export const UNATTACHED_CAP = 80;
export const UNATTACHED_WINDOW_MIN = 15;

/** The type the bytes really are (from magic numbers), or null if it isn't a JPEG, PNG or WebP. */
export function sniffImage(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "image/png";
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}
