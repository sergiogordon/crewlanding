import { SignJWT, jwtVerify } from "jose";
import { authSecret } from "@/lib/secrets";
import { parseDesign, renderSignature, type Design } from "./design";

const issuer = "crewlanding-design-studio";
const audience = "concierge-render";
const key = () => new TextEncoder().encode(authSecret());

export async function signRenderTicket(input: { tenantId: string; photoId: string; mediaId: string; design: Design }) {
  return new SignJWT({ ...input, design: renderSignature(input.design) }).setProtectedHeader({ alg: "HS256" })
    .setIssuer(issuer).setAudience(audience).setIssuedAt().setExpirationTime("4h").sign(key());
}

export async function readRenderTicket(token: string, scope: { tenantId: string; photoId: string; design?: Design }) {
  try {
    const { payload: p } = await jwtVerify(token, key(), { algorithms: ["HS256"], issuer, audience });
    const design = parseDesign(p.design);
    if (p.tenantId !== scope.tenantId || p.photoId !== scope.photoId || typeof p.mediaId !== "string" || !/^rd_[a-f0-9]{40}$/.test(p.mediaId) || !design) return null;
    if (scope.design && JSON.stringify(renderSignature(scope.design)) !== JSON.stringify(renderSignature(design))) return null;
    return { mediaId: p.mediaId, design };
  } catch {
    return null;
  }
}
