import { generateText, Output } from "ai";
import { z } from "zod";

const terra = "openai/gpt-6.1-terra";
const unavailable = "anthropic/claude-haiku-5.5";
const branch = "test/terra-preview-20261210";

if (process.env.VERCEL_ENV !== "preview" || process.env.VERCEL_GIT_COMMIT_REF !== branch) {
  throw new Error("Gateway failover probe runs only in its dedicated preview.");
}

type Route = { resolvedProviderApiModelId?: string; finalProvider?: string; modelDenied?: boolean };
async function probe(fallbacks: string[], primary = unavailable) {
  const result = await generateText({
    model: primary,
    prompt: "This synthetic failover check is for CrewLanding. Return the literal word terra in the check field.",
    output: Output.object({ schema: z.object({ check: z.literal("terra") }) }),
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(25_000),
    providerOptions: { gateway: { models: fallbacks, only: ["openai"], tags: ["feature:crewlanding-terra-failover-preview"] } },
  });
  const route = (result.providerMetadata?.gateway?.routing ?? {}) as Route;
  const routeInfo = route as Route & { canonicalSlug?: string; originalModelId?: string; modelAttempts?: unknown[] };
  const attempts = routeInfo.modelAttempts?.map(a => {
    if (!a || typeof a !== "object") return {};
    return Object.fromEntries(Object.entries(a).filter(([k,v]) =>
      /^(model|modelId|canonicalSlug|status|success|provider|errorType)$/.test(k) && (typeof v === "boolean" || (typeof v === "string" && /^[a-z0-9/._:-]+$/i.test(v)))
    ));
  });
  return { resolved: route.resolvedProviderApiModelId ?? routeInfo.canonicalSlug ?? result.response.modelId, provider: route.finalProvider ?? null, value: result.output.check, attempts };
}

const control = await probe([]).then(
  () => ({ failed: false, status: null }),
  (e: { statusCode?: number }) => ({ failed: true, status: e.statusCode ?? null }),
);
try {
  const [fallback, direct] = await Promise.all([probe([terra]), probe([], terra)]);
  const ok = control.failed && !!control.status && /gpt-6\.1-terra/i.test(JSON.stringify(fallback)) && /gpt-6\.1-terra/i.test(direct.resolved) && fallback.value === "terra";
  console.log("[terra-failover] " + JSON.stringify({ ok, control, fallback, direct }));
} catch (e) {
  const failure = e as { statusCode?: number; name?: string };
  console.log("[terra-failover] " + JSON.stringify({ ok: false, control, fallbackError: failure.name ?? "UnknownError", status: failure.statusCode ?? null }));
}
