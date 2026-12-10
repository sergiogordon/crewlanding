import { generateText, Output, tool } from "ai";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { DRAFT_SYSTEM, draftPrompt } from "@/lib/ai";
import { SiteContentSchema } from "@/lib/content";
import { draftSchema, tidyDraft } from "@/lib/estimate/types";
import { applyPatch, DEFAULT_DESIGN, priceDesign } from "@/lib/concierge/design";

const model = "openai/gpt-6.1-terra";
const tags = (check: string) => ({ gateway: { tags: ["feature:terra-preview-smoke", "check:" + check] } });
type Routing = { gateway?: { routing?: { resolvedProviderApiModelId?: string; finalProvider?: string } } };
async function run<T extends Record<string, unknown>>(check: string, cb: () => Promise<{ response: { modelId: string }; providerMetadata?: unknown; output: T }>, valid: (o: T) => boolean) {
  const start = Date.now();
  try {
    const result = await cb();
    const routing = (result.providerMetadata as Routing | undefined)?.gateway?.routing;
    const resolved = routing?.resolvedProviderApiModelId ?? result.response.modelId;
    return { check, ok: /gpt-6\.1-terra/i.test(resolved) && valid(result.output), resolved, provider: routing?.finalProvider ?? null, ms: Date.now() - start };
  } catch (error) {
    const e = error as { name?: string; statusCode?: number };
    return { check, ok: false, error: e.name ?? "UnknownError", status: e.statusCode ?? null, ms: Date.now() - start };
  }
}
async function main() {
  if (process.env.VERCEL_ENV !== "preview" || process.env.VERCEL_GIT_COMMIT_REF !== "test/terra-preview-20261210") {
    throw new Error("Terra probe must run only on its dedicated preview branch");
  }
  // Only committed public demo artwork and an in-memory solid-color fixture.
  const yard = await readFile(join(process.cwd(), "public/samples/yard-front.jpg"));
  const notYard = await sharp({ create: { width: 256, height: 256, channels: 3, background: "#3250ff" } }).png().toBuffer();
  const scope = draftSchema(["mulch", "bed-prep", "edging"]);
  const checkPhoto = (data: Uint8Array, mediaType: string, expected: boolean, check: string) =>
    run(check, () => generateText({
      model,
      system: "You screen photos sent to a landscaping company. Answer only with the requested JSON.",
      messages: [{ role: "user", content: [
        { type: "text", text: "Is this a real camera photograph of an outdoor residential or commercial area where landscaping could be designed: a yard, lawn, garden bed, planting strip, driveway edge or the exterior of a house or building? Answer isYard=false for flat or synthetic graphics, solid colors, drawings, screenshots, documents, indoor rooms, people, pets, products or anything else." },
        { type: "file", data, mediaType },
      ] }],
      output: Output.object({ schema: z.object({ isYard: z.boolean() }) }),
      abortSignal: AbortSignal.timeout(15_000), maxRetries: 0,
      providerOptions: { ...tags(check), openai: { reasoningEffort: "low" } },
    }), (o) => o.isYard === expected);

  const checks = await Promise.all([
    run("photo-scope", () => generateText({
      model,
      system: "Scope a small landscaping job based on the photo and request. Never invent prices. Use only the allowed SKUs.",
      messages: [{ role: "user", content: [
        { type: "text", text: "Refresh the front bed with black mulch and steel edging. Allowed SKUs: mulch per cubic yard, bed-prep per square foot, edging per linear foot. Provide a conservative estimate scope and observations from the photo." },
        { type: "file", data: yard, mediaType: "image/jpeg" },
      ] }],
      output: Output.object({ schema: scope }),
      abortSignal: AbortSignal.timeout(30_000), maxRetries: 0,
      providerOptions: { ...tags("photo-scope"), openai: { reasoningEffort: "low" } },
    }), (o) => Boolean(tidyDraft(o)) && o.observations.some((x) => x.trim().length > 5) && o.scope.some((x) => x.sku === "mulch")),
    checkPhoto(yard, "image/jpeg", true, "yard-photo"),
    checkPhoto(notYard, "image/png", false, "non-yard"),
    run("site-draft", () => generateText({
      model, system: DRAFT_SYSTEM,
      prompt: draftPrompt({ businessName: "Sample Yard Crew", trade: "landscaping", serviceArea: "Central Texas", services: "Mulch, bed cleanup, steel edging", difference: "Photo-based estimates and straightforward options." }),
      output: Output.object({ schema: SiteContentSchema }),
      abortSignal: AbortSignal.timeout(25_000), maxRetries: 0,
      providerOptions: tags("site-draft"),
    }), (o) => o.services.length >= 3),
  ]);
  let submitted = false;
  const update = tool({
    description: "Update the fixture design and compute a price from the CrewLanding rate sheet.",
    inputSchema: z.object({ mulch: z.literal("black"), area: z.number() }),
    execute: (input) => Promise.resolve(priceDesign(applyPatch(DEFAULT_DESIGN, input))),
  });
  const submit = tool({
    description: "Request approval for a synthetic CrewLanding quote.",
    inputSchema: z.object({ note: z.string() }),
    execute: () => { submitted = true; return Promise.resolve({ simulated: true }); },
  });
  const config = {
    model, maxRetries: 0, abortSignal: AbortSignal.timeout(25_000),
    providerOptions: { ...tags("pricing-and-approval"), openai: { reasoningEffort: "low" as const } },
  };
  try {
    const price = await generateText({
      ...config,
      prompt: "Use update_design to price a 250 square foot bed with black mulch.",
      tools: { update_design: update }, toolChoice: { type: "tool", toolName: "update_design" },
    });
    const request = await generateText({
      ...config, abortSignal: AbortSignal.timeout(25_000),
      prompt: "Use submit_quote to request approval for my synthetic test with note: black mulch.",
      tools: { submit_quote: submit }, toolChoice: { type: "tool", toolName: "submit_quote" },
      toolApproval: { submit_quote: { type: "denied", reason: "Fixture decline; no submission authorized." } },
    });
    const priceResult = z.object({low:z.number(), high:z.number()}).safeParse(price.toolResults[0]?.output).data;
    const parts = request.content.map((p) => p.type);
    const priceMetadata = (price.providerMetadata as Routing | undefined)?.gateway?.routing;
    const quoteMetadata = (request.providerMetadata as Routing | undefined)?.gateway?.routing;
    const priceResolved = priceMetadata?.resolvedProviderApiModelId ?? price.response.modelId;
    const quoteResolved = quoteMetadata?.resolvedProviderApiModelId ?? request.response.modelId;
    const expectedPrice = priceDesign(applyPatch(DEFAULT_DESIGN, { mulch: "black", area: 250 }));
    const rightPrice = priceResult?.low === expectedPrice.low && priceResult?.high === expectedPrice.high;
    console.log("[terra-preview] " + JSON.stringify({ tool: "update_design", ok: rightPrice && /gpt-6\.1-terra/i.test(priceResolved), resolved: priceResolved, expected: [expectedPrice.low, expectedPrice.high], actual: priceResult ? [priceResult.low, priceResult.high] : null }));
    console.log("[terra-preview] " + JSON.stringify({ tool: "submit_quote", ok: !submitted && parts.includes("tool-approval-request") && parts.includes("tool-approval-response") && /gpt-6\.1-terra/i.test(quoteResolved), resolved: quoteResolved, parts, submitted }));
  } catch (error) {
    const e = error as { name?: string; statusCode?: number };
    console.log("[terra-preview] " + JSON.stringify({ tool: "pricing-and-approval", ok: false, error: e.name ?? "UnknownError", status: e.statusCode ?? null }));
  }
  for (const item of checks) console.log("[terra-preview] " + JSON.stringify(item));
}

await main();
