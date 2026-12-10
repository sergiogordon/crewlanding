import { generateText, Output } from "ai";
import { gateway } from "@ai-sdk/gateway";
import { z } from "zod";

const terra = "openai/gpt-6.1-terra";
const unavailable = "openai/crewlanding-intentionally-unavailable-for-preview";
const branch = "test/terra-preview-20261210";

if (process.env.VERCEL_ENV !== "preview" || process.env.VERCEL_GIT_COMMIT_REF !== branch) {
  throw new Error("Gateway failover probe runs only in its dedicated preview.");
}

type Route = { resolvedProviderApiModelId?: string; finalProvider?: string; modelDenied?: boolean };
async function probe(fallbacks: string[]) {
  const result = await generateText({
    model: unavailable,
    prompt: "This synthetic failover check is for CrewLanding. Return the literal word terra in the check field.",
    output: Output.object({ schema: z.object({ check: z.literal("terra") }) }),
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(25_000),
    providerOptions: { gateway: { models: fallbacks, tags: ["feature:crewlanding-terra-failover-preview"] } },
  });
  const route = (result.providerMetadata?.gateway?.routing ?? {}) as Route;
  const generationId = result.providerMetadata?.gateway?.generationId;
  let servedModel: string | null = null;
  let lookupStatus: number | null = null;
  if (typeof generationId === "string") {
    try {
      servedModel = (await gateway.getGenerationInfo({ id: generationId })).model;
    } catch (error) {
      lookupStatus = (error as {statusCode?: number}).statusCode ?? null;
    }
  }
  const routing = JSON.stringify(route);
  return { resolved: servedModel ?? route.resolvedProviderApiModelId ?? result.response.modelId, provider: route.finalProvider ?? null, value: result.output.check, servedModel, lookupStatus, gatewayRoutingMentionsTerra: /gpt-6\\.1-terra/i.test(routing), routingFields: Object.keys(route) };
}

const control = await probe([]).then(
  () => ({ failed: false, status: null }),
  (e: { statusCode?: number }) => ({ failed: true, status: e.statusCode ?? null }),
);
try {
  const fallback = await probe([terra]);
  const ok = control.failed && !!control.status && /gpt-6\.1-terra/i.test(fallback.resolved) && fallback.value === "terra";
  console.log("[terra-failover] " + JSON.stringify({ ok, control, fallback }));
} catch (e) {
  const failure = e as { statusCode?: number; name?: string };
  console.log("[terra-failover] " + JSON.stringify({ ok: false, control, fallbackError: failure.name ?? "UnknownError", status: failure.statusCode ?? null }));
}
