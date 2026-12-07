"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useEveAgent } from "eve/react";
import { ArrowUp, ArrowUpRight, Leaf, Loader2, RotateCcw } from "lucide-react";
import { ScrollArea, ScrollAreaContent, ScrollAreaScrollbar, ScrollAreaThumb, ScrollAreaViewport } from "@ui-sdk/react/scroll-area";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  applyPatch, AREA_RANGE, areaOf, changedFields, claimsUnpricedSize, cleanPatch, CONCIERGE_BRIEF_EVENT, DEFAULT_DESIGN, describeChange, EDGE_RANGE, edgeOf, designBrief, interpret, money, MULCHES, parseSize, priceDesign, SAMPLE_AREA, SAMPLE_EDGE, sizePatch, STONE_LABELS, STONE_SCALES, STYLES,
  type BriefPhoto, type ConciergeBriefDetail, type Design, type DesignPatch, type Planting, type Style,
} from "@/lib/concierge/design";
import { DesignPreview, type Keynotes } from "./design-preview";
import { YardRender } from "./yard-render";

type Turn = { id: number; role: "user" | "concierge"; text: string };
const SUGGESTIONS = ["Black mulch", "Roses instead of hedges", "More color", "Scale up the stones", "Make it modern", "Something artistic"];
const EVE_TIMEOUT_MS = 15_000;
const ASSISTANT_COOLDOWN_MS = 60_000;

const GREETING: Turn = { id: 0, role: "concierge", text: "This is a typical front bed to start from. Tell me what you'd change, in your own words: the mulch, hedges or roses, how much color, the stone, the overall feel, or how big your bed is. I'll redraw the plan and reprice it as we go." };

const STYLE_LABEL: Record<Style, string> = { classic: "Classic", modern: "Modern", artist: "Artistic" };
const MULCH_LABEL = { hardwood: "Hardwood", cedar: "Cedar", black: "Black" } as const;
const MULCH_SWATCH = { hardwood: "#8a6238", cedar: "#b5653a", black: "#26211e" } as const;
const COLOR_LABEL = ["Green only", "A little", "Plenty", "Full color"] as const;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** True when the message states a bed size. A stated size counts as the visitor's own even when it equals the example bed's. */
const statedSize = (text: string) => { const size = parseSize(text); return size.area !== undefined || size.edge !== undefined; };

/** Eases a number toward its new value so the price visibly moves when the design changes. */
function useTween(target: number, ms = 480) {
  const [value, setValue] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    if (current.current === target) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { current.current = target; setValue(target); return; }
    const from = current.current;
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / ms);
      current.current = from + (target - from) * (1 - Math.pow(1 - k, 3));
      setValue(current.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}

/**
 * Designer concierge: talk to the Eve agent in plain language and watch the
 * live drawing and the estimate change. If the agent can't be reached (no
 * model configured, offline), the same request goes through the built-in
 * interpreter so the demo never dead-ends. Both paths end in the same
 * applyPatch(), and the price always comes from priceDesign().
 */
type RevisionMode = {
  initialDesign: Design | null;
  savedDesign?: Design | null;
  context?: readonly string[];
  busy: boolean;
  onSave: (design: Design) => void | Promise<void>;
};

type Props = {
  business?: string;
  tenantId?: string;
  samples?: readonly { key: string; src: string; label: string }[];
  revision?: RevisionMode;
};

/** A local recommendation can still be useful without the assistant, and never applies itself. */
function offlineRecommendations(design: Design): string {
  const upkeep = design.planting === "roses"
    ? "Try clipped hedges if you prefer a quieter border with fewer blooms."
    : "Try shrub roses if you want flowers to be the focus of the front border.";
  const contrast = design.mulch === "black"
    ? "Cedar mulch will soften the contrast and warm up the bed."
    : "Black mulch will make the planting stand out against a darker background.";
  const color = design.color >= 2
    ? "A smaller amount of seasonal color gives the border a calmer look."
    : "A little more seasonal color makes the bed feel brighter.";
  return `${upkeep} ${contrast} ${color} Tell me which change you want to try.`;
}

export function DesignerConcierge({ business = "Brazos Valley Landscaping", tenantId, samples = [], revision }: Props) {
  const baseDesign = revision?.initialDesign ?? DEFAULT_DESIGN;
  const [design, setDesign] = useState<Design>(baseDesign);
  const [turns, setTurns] = useState<Turn[]>(() => revision ? [{
    ...GREETING,
    text: revision.initialDesign
      ? "This starts from the version you selected. Ask me what I’d change, or tell me what to try. Nothing replaces your earlier estimate."
      : `The first estimate didn’t include an editable planting plan, so this starts from an example bed.${revision.context?.length ? ` Your estimate includes ${revision.context.join(", ")}. We can build on that with a new concept.` : ""} Ask me what I’d change, or tell me what to try.`,
  }] : [GREETING]);
  const [text, setText] = useState("");
  const [thinking, setThinking] = useState(false);
  const [handedOff, setHandedOff] = useState(false);
  // The visitor's own yard photo, if they added one here. It goes with the quote so the estimate draws on it too.
  const yardPhoto = useRef<BriefPhoto | null>(null);
  // The price below is only for the visitor's own yard once they have said how big it is (typed here,
  // stated in chat, or by choosing the example bed on purpose). Until then it is the example bed.
  const [sizeChosen, setSizeChosen] = useState(Boolean(revision?.initialDesign));
  const [areaText, setAreaText] = useState(revision?.initialDesign ? String(areaOf(baseDesign)) : "");
  const [edgeText, setEdgeText] = useState(revision?.initialDesign ? String(edgeOf(baseDesign)) : "");
  const [sizeError, setSizeError] = useState("");
  const sized = sizeChosen || design.area !== SAMPLE_AREA || design.edge !== SAMPLE_EDGE;
  const designRef = useRef(design);
  const nextId = useRef(1);
  const token = useRef<{ value: string; at: number } | null>(null);
  // Set when the assistant fails; after a cool-down the next message tries it again.
  const eveOffline = useRef(0);
  const [failed, setFailed] = useState<{ text: string; before: Design } | null>(null);
  const seenCalls = useRef(new Set<string>());
  const inFlight = useRef<{ before: Design; sentAt: number; messageCount: number; userText: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const inputId = useId();
  const pricing = priceDesign(design);

  useEffect(() => { designRef.current = design; }, [design]);
  // Keep the size boxes in step when the size was stated in chat.
  useEffect(() => {
    if (design.area !== SAMPLE_AREA || design.edge !== SAMPLE_EDGE) { setAreaText(String(design.area ?? SAMPLE_AREA)); setEdgeText(String(design.edge ?? SAMPLE_EDGE)); }
  }, [design.area, design.edge]);

  // Eve client hook. `bearer` is called per request; getToken() below mints/caches the short-lived studio token.
  const agent = useEveAgent({
    auth: { bearer: async () => (await getToken()) ?? "" },
  });

  async function getToken() {
    const cached = token.current;
    if (cached && Date.now() - cached.at < 10 * 60_000) return cached.value;
    const res = await fetch("/api/concierge/token", { method: "POST", signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return null;
    const data = (await res.json()) as { token?: string };
    if (!data.token) return null;
    token.current = { value: data.token, at: Date.now() };
    return data.token;
  }

  const say = useCallback((role: Turn["role"], body: string) => {
    setTurns((t) => [...t, { id: nextId.current++, role, text: body }]);
  }, []);

  /** Built-in interpreter: same patch, same pricing, no network. */
  const applyOffline = useCallback((userText: string, note?: string) => {
    const before = designRef.current;
    if (revision && /\b(recommend|suggestions?|what (would|should|could) (you|i|we) (change|try|improve|do))\b/i.test(userText)) {
      say("concierge", offlineRecommendations(before));
      return;
    }
    const { patch, understood, notes } = interpret(userText, before);
    const after = applyPatch(before, patch);
    setDesign(after);
    if (statedSize(userText)) setSizeChosen(true);
    const caps = notes?.length ? ` ${notes.join(". ")}.` : "";
    say("concierge", understood
      ? `${describeChange(before, after)}${caps} The estimate below is updated.${note ? ` (${note})` : ""}`
      : "I can change mulch (black, cedar, hardwood), roses or hedges, how much color, the size of the stones, the style (classic, modern, artistic), or the bed size (like 400 sq ft or 20x20). What would you like to try?");
  }, [revision, say]);

  const settle = useCallback((applied: { design: Design; reply: string } | null) => {
    const run = inFlight.current;
    if (!run) return;
    clearTimeout(run.timer);
    inFlight.current = null;
    setThinking(false);
    if (applied) {
      setDesign(applied.design);
      say("concierge", applied.reply);
    } else {
      eveOffline.current = Date.now();
      void Promise.resolve(agent.cancel()).catch(() => undefined);
      setFailed({ text: run.userText, before: run.before });
      applyOffline(run.userText, "the design assistant didn't answer, so I used the built-in helper");
    }
  }, [agent, applyOffline, say]);

  // Data flow of one turn: send() -> Eve agent -> update_design tool returns a patch -> this effect applies it
  // to the live design -> `pricing` (computed on each render from the design) updates with it.
  // Read the agent's finished turn: its update_design results and its words.
  useEffect(() => {
    const run = inFlight.current;
    if (!run) return;
    if (agent.error) return settle(null);
    if (agent.status !== "idle") return;
    const fresh = agent.messages.slice(run.messageCount).filter((m) => m.role === "assistant");
    if (!fresh.length) return;
    let next = run.before;
    let sawTool = false;
    let words = "";
    for (const m of fresh) {
      for (const part of m.parts) {
        if (part.type === "tool" && part.name === "update_design" && part.state === "completed" && !seenCalls.current.has(part.callId)) {
          seenCalls.current.add(part.callId);
          const out = part.output as { patch?: unknown } | undefined;
          next = applyPatch(next, cleanPatch(out?.patch));
          sawTool = true;
        }
        if (part.type === "text" && part.state !== "streaming") words += (words ? " " : "") + part.text.trim();
      }
    }
    if (!sawTool && !words) return;
    // A size the homeowner stated always reaches the price, even if the model skipped it.
    const size = parseSize(run.userText);
    next = applyPatch(next, sizePatch(size));
    if (statedSize(run.userText)) setSizeChosen(true);
    const changed = describeChange(run.before, next);
    // Apply only what this request changed, on top of the design as it is now, so a material or
    // bed-size change made while the assistant was answering isn't undone by its reply.
    const asked: Record<string, unknown> = {};
    for (const k of changedFields(run.before, next)) asked[k] = next[k];
    next = applyPatch(designRef.current, asked as DesignPatch);
    const caps = size.notes.length ? ` ${size.notes.join(". ")}.` : "";
    // The model's words are shown only if they claim no bed size we didn't price; otherwise use our own.
    const reply = words && !claimsUnpricedSize(words, next) ? words : `${changed}${caps} The estimate below is updated.`;
    settle({ design: next, reply });
  }, [agent.messages, agent.status, agent.error, settle]);

  // Fallback: if there's no token, the agent errors, or nothing answers in EVE_TIMEOUT_MS, settle(null)
  // switches to the offline interpreter so the demo never dead-ends.
  async function send(raw: string, again = false) {
    const userText = raw.trim().slice(0, 300);
    if (!userText || thinking) return;
    setText("");
    setHandedOff(false);
    setFailed(null);
    if (!again) say("user", userText);
    if (eveOffline.current && Date.now() - eveOffline.current < ASSISTANT_COOLDOWN_MS) return applyOffline(userText);
    let ok = false;
    try { ok = Boolean(await getToken()); } catch { ok = false; }
    if (!ok) {
      eveOffline.current = Date.now();
      setFailed({ text: userText, before: designRef.current });
      return applyOffline(userText, "the design assistant isn't reachable, so I used the built-in helper");
    }
    eveOffline.current = 0;
    setThinking(true);
    const before = designRef.current;
    const timer = setTimeout(() => settle(null), EVE_TIMEOUT_MS);
    inFlight.current = { before, sentAt: Date.now(), messageCount: agent.messages.length, userText, timer };
    try {
      // The agent only sees the design as it stands now, so relative asks ("more color") are right.
      const context = revision ? `\n[This is an estimate revision.${revision.context?.length ? ` Original estimate scopes include: ${revision.context.join(", ")}.` : ""} If I only ask for advice, give specific suggestions based on the current design without changing it; apply a change only when I request it.]` : "";
      await agent.send(`${userText}\n\n[Current design for update_design's "current" field: ${JSON.stringify(before)}]${context}`);
    } catch {
      settle(null);
    }
  }

  // The helper already applied that request, so undo it before asking the assistant again;
  // otherwise a relative ask like "more color" would be applied twice.
  function retryAssistant() {
    if (!failed || thinking) return;
    const { text: again, before } = failed;
    designRef.current = before;
    setDesign(before);
    eveOffline.current = 0;
    void send(again, true);
  }

  function applySize(area: number | undefined, edge: number | undefined, chosen = true) {
    const before = designRef.current;
    const size = { area, edge, notes: [] as string[] };
    const after = applyPatch(before, sizePatch(size as ReturnType<typeof parseSize>));
    designRef.current = after;
    setDesign(after);
    setFailed(null);
    setSizeChosen(chosen);
    setAreaText(String(after.area ?? SAMPLE_AREA));
    setEdgeText(String(after.edge ?? SAMPLE_EDGE));
    say("concierge", `${describeChange(before, after)} The estimate below is updated.`);
  }

  function submitSize(e: React.FormEvent) {
    e.preventDefault();
    const area = Number(areaText.replace(/,/g, ""));
    const edge = edgeText.trim() ? Number(edgeText.replace(/,/g, "")) : undefined;
    if (!Number.isFinite(area) || area < AREA_RANGE.min || area > AREA_RANGE.max) { setSizeError(`Enter the bed area, ${AREA_RANGE.min} to ${AREA_RANGE.max.toLocaleString("en-US")} sq ft.`); return; }
    if (edge !== undefined && (!Number.isFinite(edge) || edge < EDGE_RANGE.min || edge > EDGE_RANGE.max)) { setSizeError(`Edging length should be ${EDGE_RANGE.min} to ${EDGE_RANGE.max} ft, or leave it blank.`); return; }
    setSizeError("");
    applySize(Math.round(area), edge === undefined ? undefined : Math.round(edge));
  }

  // The material board: a direct change to one part of the design. Same patch path as a chat
  // request, without a chat message, so the conversation stays about what the homeowner asked.
  function adjust(patch: DesignPatch) {
    const before = designRef.current;
    const after = applyPatch(before, patch);
    if (!changedFields(before, after).length) return;
    designRef.current = after;
    setDesign(after);
    setHandedOff(false);
    // "Ask the assistant again" rewinds to the design before the failed request; after a
    // newer edit that would throw the edit away, so the offer is withdrawn.
    setFailed(null);
  }

  // "Get this quote": hands the whole design (not just the price) to the quote form via a window event.
  // The form posts it with the quote so the server prices the same design.
  function requestDesigner() {
    if (!sized) { setSizeError("Tell me your bed size first (or start with a typical bed) so the quote is for your yard."); document.getElementById(`${inputId}-area`)?.focus(); return; }
    if (revision) {
      void revision.onSave(design);
      return;
    }
    window.dispatchEvent(new CustomEvent<ConciergeBriefDetail>(CONCIERGE_BRIEF_EVENT, { detail: { brief: designBrief(design, pricing), design, ...(yardPhoto.current ? { photos: [yardPhoto.current] } : {}) } }));
    setHandedOff(true);
    document.getElementById("quote")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  // Keynote numbers on the plan are the line numbers of the estimate.
  const lineNo = (...prefixes: string[]) => { const i = pricing.lines.findIndex((l) => prefixes.some((x) => l.sku.startsWith(x))); return i < 0 ? undefined : i + 1; };
  const keynotes: Keynotes = { mulch: lineNo("MULCH-"), edge: lineNo("EDGE-"), border: lineNo("HEDGE-", "ROSE-"), stone: lineNo("STONE-"), color: lineNo("BLOOM-"), grass: lineNo("GRASS-"), light: lineNo("LIGHT-"), art: lineNo("ART-") };

  // Briefly mark the estimate lines a change touched.
  const lineKey = pricing.lines.map((l) => `${l.sku}:${l.total}`).join("|");
  const lastLines = useRef(lineKey);
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (lastLines.current === lineKey) return;
    const before = new Set(lastLines.current.split("|"));
    lastLines.current = lineKey;
    setTouched(new Set(lineKey.split("|").filter((k) => !before.has(k)).map((k) => k.split(":")[0])));
    const t = setTimeout(() => setTouched(new Set()), 1800);
    return () => clearTimeout(t);
  }, [lineKey]);

  const low = useTween(pricing.low);
  const high = useTween(pricing.high);
  const materialShare = Math.round((pricing.materials / Math.max(1, pricing.materials + pricing.labor)) * 100);

  // Keep the newest message in view, scrolling the conversation only (never the page).
  const logEnd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (turns.length < 2 && !thinking) return;
    let el: HTMLElement | null = logEnd.current;
    while (el && el.scrollHeight <= el.clientHeight + 1) el = el.parentElement?.closest<HTMLElement>("[data-concierge-log], [data-concierge-log] *") ?? null;
    el?.scrollTo({ top: el.scrollHeight, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [turns.length, thinking, failed]);

  const plan = <DesignPreview design={design} keynotes={keynotes} />;
  const comparedDesign = revision?.savedDesign ?? revision?.initialDesign;
  const revisionChanged = !comparedDesign || changedFields(comparedDesign, design).length > 0;
  const suggestions = revision ? [
    "What would you change?",
    design.mulch === "black" ? "Try cedar mulch" : "Try black mulch",
    design.planting === "roses" ? "Try clipped hedges" : "Try shrub roses",
    design.style === "modern" ? "Make it more classic" : "Make it modern",
    design.color >= 2 ? "Less seasonal color" : "More seasonal color",
  ] : SUGGESTIONS;
  const sizeLabel = `${areaOf(design).toLocaleString("en-US")} sq ft · ${edgeOf(design)} ft of edge`;

  return (
    <div className={cn("studio overflow-hidden rounded-[28px]", revision ? "mt-6" : "mt-12")} data-concierge>
      <header className="grid gap-x-12 gap-y-4 px-5 pt-8 sm:px-10 sm:pt-11 lg:grid-cols-[1.32fr_1fr] lg:items-end">
        <div>
          <p className="studio-eyebrow flex items-center gap-2"><span className="size-1.5 rounded-full bg-[var(--sage)]" aria-hidden /> Designer concierge</p>
          <h3 className="mt-4 font-display text-[2rem] leading-[1.04] font-medium tracking-[-0.02em] text-balance sm:text-[2.75rem]">{revision ? "Make this concept your own." : "Say what you’d change. Watch the plan redraw."}</h3>
        </div>
        <p className="max-w-md text-[15px] leading-relaxed text-[var(--cream)]/65">
          {revision
            ? "Try an idea, see the revised planting plan, and save it as a new design. Your original estimate stays as it is."
            : <>Every change is repriced from {business}&apos;s current price list the moment you make it. A designer confirms the final number on site.</>}
        </p>
      </header>

      <div className="grid gap-5 px-5 pt-7 pb-6 sm:px-10 sm:pt-9 sm:pb-8 lg:grid-cols-[1.32fr_1fr]">
        <div className="studio-sheet">
          {tenantId && !revision
            ? <YardRender tenantId={tenantId} design={design} samples={samples} onPhoto={(p) => { yardPhoto.current = p; setHandedOff(false); }} fallback={plan} />
            : plan}
        </div>

        <section aria-label="Conversation with the designer concierge" className="studio-panel flex min-h-0 flex-col">
          <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3.5 sm:px-5">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--sage)] text-[var(--ink)]"><Leaf className="size-4" aria-hidden /></span>
            <div className="min-w-0">
              <p className="text-sm leading-tight font-medium">Your concierge</p>
              <p className="text-xs text-[var(--cream)]/55" role="status">{thinking ? "Redrawing your plan…" : "Ask for anything. The plan and the price follow."}</p>
            </div>
          </div>

          <ScrollArea className="relative min-h-64 flex-1 lg:min-h-48" data-concierge-log>
            <ScrollAreaViewport role="log" aria-label="Messages" aria-live="polite" className="absolute inset-0">
              <ScrollAreaContent className="space-y-4 p-4 sm:p-5">
                {turns.map((t) => t.role === "user" ? (
                  <p key={t.id} className="ml-auto w-fit max-w-[85%] animate-rise rounded-[18px] rounded-br-md bg-[var(--cream)] px-3.5 py-2 text-sm text-[var(--ink)]">{t.text}</p>
                ) : (
                  <p key={t.id} className="max-w-[92%] animate-rise border-l-2 border-[var(--sage)]/60 pl-3.5 text-[15px] leading-relaxed text-[var(--cream)]/90">{t.text}</p>
                ))}
                {thinking && (
                  <p className="flex items-center gap-1.5 pl-4" role="status" aria-label="Adjusting the design">
                    {[0, 1, 2].map((i) => <span key={i} className="size-1.5 animate-bounce rounded-full bg-[var(--sage)]" style={{ animationDelay: `${i * 140}ms` }} />)}
                  </p>
                )}
                {failed && !thinking && (
                  <p className="pl-4 text-xs text-[var(--cream)]/55" role="status">
                    The design assistant is slow right now, so the built-in helper answered.{" "}
                    <button type="button" className="inline-flex items-center gap-1 font-medium text-[var(--sage)] underline-offset-2 hover:underline" onClick={retryAssistant}><RotateCcw className="size-3" aria-hidden /> Ask the assistant again</button>
                  </p>
                )}
                <div ref={logEnd} />
              </ScrollAreaContent>
            </ScrollAreaViewport>
            <ScrollAreaScrollbar><ScrollAreaThumb /></ScrollAreaScrollbar>
          </ScrollArea>

          <div className="border-t border-white/10 p-4 sm:p-5">
            <p className="studio-eyebrow !text-[10px] !text-[var(--cream)]/45">Try saying</p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {suggestions.map((s) => (
                <button key={s} type="button" disabled={thinking} onClick={() => void send(s)} className="studio-chip">{s}</button>
              ))}
            </div>
            <form className="studio-composer mt-4" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
              <label htmlFor={inputId} className="sr-only">Describe a change to your landscape design</label>
              <input id={inputId} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="Roses instead of hedges, and more color" autoComplete="off" disabled={thinking} />
              <button type="submit" aria-label="Send" disabled={thinking || !text.trim()}><ArrowUp className="size-4" strokeWidth={2.5} aria-hidden /></button>
            </form>
          </div>
        </section>
      </div>

      {/* The material board: every part of the design, adjustable directly. */}
      <div className="grid grid-cols-2 gap-px border-y border-white/10 bg-white/10 lg:grid-cols-[1.3fr_1fr_1.1fr_1fr_1fr]">
        <Spec label="Style" value={STYLE_LABEL[design.style]} className="col-span-2 lg:col-span-1">
          <SegmentedControl aria-label="Style" value={design.style} onValueChange={(v) => v && adjust({ style: v as Style })} className="segmented">
            <SegmentedControlIndicator />
            {STYLES.map((s) => <SegmentedControlItem key={s} value={s}>{STYLE_LABEL[s]}</SegmentedControlItem>)}
          </SegmentedControl>
        </Spec>
        <Spec label="Mulch" value={MULCH_LABEL[design.mulch]}>
          <div role="radiogroup" aria-label="Mulch" className="flex gap-2.5">
            {MULCHES.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={design.mulch === m} aria-label={`${MULCH_LABEL[m]} mulch`} onClick={() => adjust({ mulch: m })} className="studio-swatch" style={{ background: `repeating-linear-gradient(115deg, rgb(255 255 255 / .09) 0 2px, transparent 2px 7px), ${MULCH_SWATCH[m]}` }} />
            ))}
          </div>
        </Spec>
        <Spec label="Border" value={design.planting === "roses" ? "Shrub roses" : "Clipped hedges"}>
          <SegmentedControl aria-label="Front border planting" value={design.planting} onValueChange={(v) => v && adjust({ planting: v as Planting })} className="segmented">
            <SegmentedControlIndicator />
            <SegmentedControlItem value="hedge">Hedges</SegmentedControlItem>
            <SegmentedControlItem value="roses">Roses</SegmentedControlItem>
          </SegmentedControl>
        </Spec>
        <Spec label="Color" value={COLOR_LABEL[design.color]}>
          <div role="radiogroup" aria-label="Seasonal color" className="flex items-end gap-1.5">
            {COLOR_LABEL.map((name, level) => (
              <button key={name} type="button" role="radio" aria-checked={design.color === level} aria-label={name} onClick={() => adjust({ color: level as Design["color"] })} className="studio-step" data-on={level <= design.color || undefined}>
                <span style={{ height: `${8 + level * 7}px` }} />
              </button>
            ))}
          </div>
        </Spec>
        <Spec label="Stone" value={cap(STONE_LABELS[design.stones])}>
          <div role="radiogroup" aria-label="Stone size" className="flex items-center gap-1.5">
            {STONE_SCALES.map((scale) => (
              <button key={scale} type="button" role="radio" aria-checked={design.stones === scale} aria-label={cap(STONE_LABELS[scale])} onClick={() => adjust({ stones: scale })} className="studio-stone">
                <span style={{ width: `${5 + scale * 5}px`, height: `${4 + scale * 4}px` }} />
              </button>
            ))}
          </div>
        </Spec>
      </div>

      {/* The estimate: a paper ticket, numbered to match the plan. */}
      <div className="p-5 sm:p-10">
        <div className="studio-ticket grid lg:grid-cols-[minmax(0,.92fr)_minmax(0,1.25fr)]">
          <div className="flex flex-col p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-[11px] font-semibold tracking-[.16em] text-muted-foreground uppercase">Estimated range</p>
              <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-medium", sized ? "bg-brand-soft text-foreground" : "bg-amber-100 text-amber-900")}>{sized ? `Your bed · ${sizeLabel}` : `Example bed · ${sizeLabel}`}</span>
            </div>
            <p className="mt-3 font-display text-[2rem] leading-none font-medium tracking-[-0.02em] whitespace-nowrap tabular-nums min-[420px]:text-[2.5rem] lg:text-[2.35rem] xl:text-[2.75rem]" aria-hidden>
              {money(low)} <span className="text-[.5em] font-normal text-muted-foreground">to</span> {money(high)}
            </p>
            <p className="sr-only" aria-live="polite" data-concierge-price>{money(pricing.low)} to {money(pricing.high)}</p>

            <div className="mt-6 flex h-1.5 overflow-hidden rounded-full bg-[#d9d6c4]" aria-hidden>
              <span className="bg-[#2f5d43] transition-[width] duration-500" style={{ width: `${materialShare}%` }} />
            </div>
            <dl className="mt-2.5 flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
              <div className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#2f5d43]" aria-hidden /><dt className="text-muted-foreground">Materials</dt><dd className="font-medium tabular-nums">{money(pricing.materials)}</dd></div>
              <div className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#d9d6c4]" aria-hidden /><dt className="text-muted-foreground">Labor</dt><dd className="font-medium tabular-nums">{money(pricing.labor)}</dd></div>
              <div className="flex items-center gap-1.5"><dt className="text-muted-foreground">Crew time</dt><dd className="font-medium tabular-nums">{Math.round(pricing.laborHours)} hours</dd></div>
            </dl>

            <form className="mt-7 border-t border-dashed pt-5" onSubmit={submitSize} aria-label="Your bed size">
              <p className="text-sm font-medium">{sized ? "Your bed size" : "How big is your bed?"}</p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{sized ? "Change it any time; the estimate follows." : "The numbers above are for a typical bed until you tell us yours."}</p>
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <label className="text-xs text-muted-foreground">Area, sq ft
                  <input id={`${inputId}-area`} inputMode="numeric" className="studio-field mt-1 w-24" value={areaText} onChange={(e) => setAreaText(e.target.value)} placeholder="400" maxLength={5} />
                </label>
                <label className="text-xs text-muted-foreground">Edge, ft <span className="opacity-70">(optional)</span>
                  <input inputMode="numeric" className="studio-field mt-1 w-24" value={edgeText} onChange={(e) => setEdgeText(e.target.value)} placeholder="auto" maxLength={4} />
                </label>
                <Button type="submit" variant="outline" className="h-10">Price my bed</Button>
              </div>
              {!sized && <button type="button" className="mt-2.5 text-[13px] font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground" onClick={() => applySize(SAMPLE_AREA, SAMPLE_EDGE)}>Not sure? Start with a typical {SAMPLE_AREA} sq ft bed</button>}
              {sizeError && <p role="alert" className="mt-2 text-[13px] text-red-700">{sizeError}</p>}
            </form>

            <div className="mt-auto pt-7">
              <Button type="button" variant="brand" size="lg" className="h-12 w-full text-[15px]" onClick={requestDesigner} disabled={Boolean(revision && (!revisionChanged || revision.busy || thinking))} data-concierge-request>
                {revision?.busy ? <><Loader2 className="animate-spin" aria-hidden /> Saving your concept…</> : <>{revision ? "Save a new concept" : handedOff ? "Brief added below" : "Get this quote"} <ArrowUpRight aria-hidden /></>}
              </Button>
              <p className="mt-2.5 text-center text-xs text-muted-foreground">{revision ? "Adds a version to this estimate, not a new request or booking." : "Sends this exact design. A designer confirms the price on site."}</p>
            </div>
          </div>

          <div className="border-t border-dashed p-6 sm:p-8 lg:border-t-0 lg:border-l">
            <div className="flex items-baseline justify-between gap-3">
              <p className="font-mono text-[11px] font-semibold tracking-[.16em] text-muted-foreground uppercase">What&apos;s in it</p>
              <p className="text-xs text-muted-foreground">Numbers match the plan</p>
            </div>
            <ol className="mt-4 divide-y divide-dashed">
              {pricing.lines.map((l, i) => (
                <li key={l.sku} className={cn("-mx-2 flex items-baseline gap-3 rounded-md px-2 py-2.5 transition-colors duration-700", touched.has(l.sku) && "bg-brand-soft")}>
                  <span className="grid size-6 shrink-0 translate-y-0.5 place-items-center rounded-full border border-foreground/70 font-mono text-[10px] font-semibold">{String(i + 1).padStart(2, "0")}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm leading-snug font-medium">{l.name}</span>
                    <span className="block text-xs text-muted-foreground">{l.qty.toLocaleString("en-US")} × {l.unit}{l.why ? ` · ${l.why}` : ""}</span>
                  </span>
                  <span className="font-mono text-sm tabular-nums">{money(l.total)}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}

function Spec({ label, value, className, children }: { label: string; value: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-3 bg-[var(--ink)] px-5 py-5 sm:px-6", className)}>
      <p className="flex items-baseline justify-between gap-3">
        <span className="studio-eyebrow !text-[10px] !text-[var(--cream)]/45">{label}</span>
        <span className="text-[13px] font-medium text-[var(--cream)]/90">{value}</span>
      </p>
      <div className="flex min-h-10 items-center">{children}</div>
    </div>
  );
}
