import type { EveMessage } from "eve/react";

export type EveQuoteEditPlan = { estimateToken: string; editTokens: string[] };

/** Associate each successful receipt with its own already-rendered design and an approved photo. */
export function eveQuoteEdits(
  messages: readonly EveMessage[],
  revisions: Readonly<Record<string, readonly { editToken?: string }[]>>,
): ReadonlyMap<string, EveQuoteEditPlan> {
  const renders: { callId: string; designKey: string; photoId: string }[] = [];
  const plans = new Map<string, EveQuoteEditPlan>();
  for (const message of messages) for (const part of message.parts) {
    if (part.type !== "tool" || part.state !== "completed") continue;
    if (part.name === "render_concept") {
      const out = part.output as { status?: string; designKey?: string; photoId?: string } | undefined;
      if (out?.status === "ready" && out.designKey && out.photoId) {
        renders.push({ callId: part.callId, designKey: out.designKey, photoId: out.photoId });
      }
    } else if (part.name === "submit_quote") {
      const out = part.output as { ok?: boolean; estimateUrl?: string; designKey?: string; photoIds?: string[] } | undefined;
      const token = out?.ok ? out.estimateUrl?.match(/^\/e\/([a-z0-9]+)$/)?.[1] : undefined;
      if (!token || !out?.designKey || !Array.isArray(out.photoIds)) continue;
      const concept = renders.findLast((r) => r.designKey === out.designKey && out.photoIds!.includes(r.photoId));
      const editTokens = (concept ? revisions[concept.callId] ?? [] : []).flatMap((v) => v.editToken ? [v.editToken] : []).slice(0, 8);
      if (editTokens.length) plans.set(part.callId, { estimateToken: token, editTokens });
    }
  }
  return plans;
}

type SaveStatus = "saved" | "partial" | "failed";
type SaveArgs = {
  plan: EveQuoteEditPlan;
  post: (plan: EveQuoteEditPlan) => Promise<Response>;
  backoff: (attempt: number) => Promise<void>;
  signal: AbortSignal;
};

/** Only transient failures retry. An HTTP 200 is not enough: confirm every edit was saved. */
export async function saveEveQuoteEdits({ plan, post, backoff, signal }: SaveArgs): Promise<SaveStatus> {
  for (let attempt = 0; attempt < 4 && !signal.aborted; attempt++) {
    try {
      const response = await post(plan);
      if (response.ok) {
        const { saved } = await response.json() as { saved?: number };
        return saved === plan.editTokens.length ? "saved" : saved ? "partial" : "failed";
      }
      if (response.status < 500) return "failed";
    } catch {
      if (signal.aborted) break;
    }
    if (attempt < 3 && !signal.aborted) await backoff(attempt);
  }
  return "failed";
}
