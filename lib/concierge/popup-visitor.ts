import { createHash } from "node:crypto";

export const EVE_VISITOR_COOKIE = "crewlanding-eve-visitor";
export const EVE_VISITOR_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** A browser keeps its Eve identity across token renewals without exposing the cookie to the agent. */
export function eveVisitorId(cookie: string | undefined): string | null {
  if (!cookie || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(cookie)) return null;
  return createHash("sha256").update(cookie).digest("base64url");
}
