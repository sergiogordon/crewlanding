// In-memory stand-in for the external CRM, for local development only.
// Production always talks to the real mock on Cloudflare Workers (crm-mock/worker.js).
type Lead = { id: string; idempotencyKey: string; business: string; name: string; receivedAt: string };
const g = globalThis as unknown as { __devCrm?: Map<string, Lead> };
export const leads = (g.__devCrm ??= new Map<string, Lead>());
export const devOnly = () => process.env.NODE_ENV !== "production" && process.env.CRM_DEV_INSECURE === "1";
