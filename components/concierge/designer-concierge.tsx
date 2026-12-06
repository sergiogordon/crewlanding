"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useEveAgent } from "eve/react";
import { ArrowUpRight, Send, Sparkles } from "lucide-react";
import { ScrollArea, ScrollAreaContent, ScrollAreaScrollbar, ScrollAreaThumb, ScrollAreaViewport } from "@ui-sdk/react/scroll-area";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  applyPatch, AREA_RANGE, claimsUnpricedSize, cleanPatch, CONCIERGE_BRIEF_EVENT, DEFAULT_DESIGN, describeChange, EDGE_RANGE, designBrief, interpret, money, parseSize, priceDesign, SAMPLE_AREA, SAMPLE_EDGE, sizePatch, STYLES,
  type BriefPhoto, type ConciergeBriefDetail, type Design, type Style,
} from "@/lib/concierge/design";
import { DesignPreview } from "./design-preview";
import { YardRender } from "./yard-render";

type Turn = { id: number; role: "user" | "concierge"; text: string };
const SUGGESTIONS = ["Black mulch", "Roses instead of hedges", "More color", "Scale up the stones", "Make it modern", "Something artistic"];
const EVE_TIMEOUT_MS = 15_000;
const ASSISTANT_COOLDOWN_MS = 60_000;

const GREETING: Turn = { id: 0, role: "concierge", text: "Tell me how you'd like the front bed to change. Try black mulch, roses instead of hedges, more color, bigger stones, or a modern or artistic feel. The picture and the estimate update as we go." };

/**
 * Designer concierge: talk to the Eve agent in plain language and watch the
 * live drawing and the estimate change. If the agent can't be reached (no
 * model configured, offline), the same request goes through the built-in
 * interpreter so the demo never dead-ends. Both paths end in the same
 * applyPatch(), and the price always comes from priceDesign().
 */
export function DesignerConcierge({ business = "Brazos Valley Landscaping", tenantId, samples = [] }: { business?: string; tenantId?: string; samples?: readonly { key: string; src: string; label: string }[] }) {
  const [design, setDesign] = useState<Design>(DEFAULT_DESIGN);
  const [turns, setTurns] = useState<Turn[]>([GREETING]);
  const [text, setText] = useState("");
  const [thinking, setThinking] = useState(false);
  const [handedOff, setHandedOff] = useState(false);
  // The visitor's own yard photo, if they added one here. It goes with the quote so the estimate draws on it too.
  const yardPhoto = useRef<BriefPhoto | null>(null);
  // The price below is only for the visitor's own yard once they have said how big it is (typed here,
  // stated in chat, or by choosing the example bed on purpose). Until then it is the example bed.
  const [sizeChosen, setSizeChosen] = useState(false);
  const [areaText, setAreaText] = useState("");
  const [edgeText, setEdgeText] = useState("");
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
    const { patch, understood, notes } = interpret(userText, before);
    const after = applyPatch(before, patch);
    setDesign(after);
    const caps = notes?.length ? ` ${notes.join(". ")}.` : "";
    say("concierge", understood
      ? `${describeChange(before, after)}${caps} The estimate below is updated.${note ? ` (${note})` : ""}`
      : "I can change mulch (black, cedar, hardwood), roses or hedges, how much color, the size of the stones, the style (classic, modern, artistic), or the bed size (like 400 sq ft or 20x20). What would you like to try?");
  }, [say]);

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
    const changed = describeChange(run.before, next);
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
      await agent.send(`${userText}\n\n[Current design for update_design's "current" field: ${JSON.stringify(before)}]`);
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
    setDesign(after);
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

  function setStyle(style: Style) {
    const before = designRef.current;
    if (before.style === style) return;
    const after = applyPatch(before, { style });
    setDesign(after);
    say("concierge", `${describeChange(before, after)} The estimate below is updated.`);
  }

  // "Get this quote": hands the whole design (not just the price) to the quote form via a window event.
  // The form posts it with the quote so the server prices the same design.
  function requestDesigner() {
    if (!sized) { setSizeError("Tell me your bed size first (or start with a typical bed) so the quote is for your yard."); document.getElementById(`${inputId}-area`)?.focus(); return; }
    window.dispatchEvent(new CustomEvent<ConciergeBriefDetail>(CONCIERGE_BRIEF_EVENT, { detail: { brief: designBrief(design, pricing), design, ...(yardPhoto.current ? { photos: [yardPhoto.current] } : {}) } }));
    setHandedOff(true);
    document.getElementById("quote")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  return (
    <Card className="mt-8 gap-0 overflow-hidden py-0 shadow-sm" data-concierge>
      <CardHeader className="gap-1 border-b bg-card px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="font-display text-xl"><Sparkles className="mr-1.5 inline size-4 text-brand" aria-hidden />Designer concierge</CardTitle>
          <Badge variant="secondary">Estimate</Badge>
        </div>
        <CardDescription>Describe a change in your own words and say how big your bed is. Priced from {business}&apos;s current price list; a designer confirms the final price on site.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-0 p-0 lg:grid-cols-[1.15fr_1fr]">
        <div className="p-4 sm:p-6">
          {tenantId ? (
            <YardRender
              tenantId={tenantId} design={design} samples={samples} onPhoto={(p) => { yardPhoto.current = p; setHandedOff(false); }}
              fallback={<DesignPreview design={design} />}
            />
          ) : <DesignPreview design={design} />}
          <div className="mt-4">
            <p id={`${inputId}-style`} className="mb-1.5 text-xs font-medium text-muted-foreground">Style</p>
            <SegmentedControl aria-labelledby={`${inputId}-style`} value={design.style} onValueChange={(v) => v && setStyle(v as Style)} className="segmented">
              <SegmentedControlIndicator />
              {STYLES.map((s) => <SegmentedControlItem key={s} value={s}>{s === "artist" ? "Artistic" : s[0].toUpperCase() + s.slice(1)}</SegmentedControlItem>)}
            </SegmentedControl>
          </div>
        </div>

        <div className="flex min-h-0 flex-col border-t lg:border-t-0 lg:border-l">
          <ScrollArea className="relative h-64 lg:h-72">
            <ScrollAreaViewport role="log" aria-label="Conversation with the designer concierge" aria-live="polite" className="size-full">
              <ScrollAreaContent className="space-y-3 p-4 sm:p-5">
                {turns.map((t) => (
                  <p key={t.id} className={t.role === "user" ? "ml-8 rounded-2xl rounded-br-sm bg-primary px-3.5 py-2 text-sm text-primary-foreground" : "mr-8 rounded-2xl rounded-bl-sm bg-secondary px-3.5 py-2 text-sm"}>
                    {t.text}
                  </p>
                ))}
                {thinking && <p className="mr-8 text-sm text-muted-foreground" role="status">Adjusting the design…</p>}
                {failed && !thinking && (
                  <p className="mr-8 text-xs text-muted-foreground" role="status">
                    The design assistant is slow right now, so the built-in helper answered. {" "}
                    <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={retryAssistant}>Ask the assistant again</button>
                  </p>
                )}
              </ScrollAreaContent>
            </ScrollAreaViewport>
            <ScrollAreaScrollbar><ScrollAreaThumb /></ScrollAreaScrollbar>
          </ScrollArea>
          <div className="flex flex-wrap gap-1.5 border-t px-4 pt-3 sm:px-5">
            {SUGGESTIONS.map((s) => (
              <Button key={s} type="button" variant="outline" size="sm" className="h-8 rounded-full text-xs" disabled={thinking} onClick={() => void send(s)}>{s}</Button>
            ))}
          </div>
          <form className="flex gap-2 p-4 sm:px-5" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
            <label htmlFor={inputId} className="sr-only">Describe a change to your landscape design</label>
            <Input id={inputId} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="e.g. roses instead of hedges, and more color" autoComplete="off" disabled={thinking} />
            <Button type="submit" size="icon" aria-label="Send" disabled={thinking || !text.trim()}><Send aria-hidden /></Button>
          </form>
        </div>
      </CardContent>

      <Separator />
      <div className="grid gap-4 bg-secondary/40 p-4 sm:grid-cols-[1fr_auto] sm:items-center sm:p-6" aria-live="polite">
        <div>
          <p className="font-mono text-[11px] font-semibold tracking-[.14em] text-muted-foreground uppercase">Estimated range for your bed</p>
          <p className="mt-1 font-display text-3xl font-semibold tracking-tight" data-concierge-price>{money(pricing.low)} to {money(pricing.high)}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {pricing.lines.length} items · materials {money(pricing.materials)} · labor {money(pricing.labor)} · {pricing.laborHours} crew hours
          </p>
          <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={submitSize} aria-label="Your bed size">
            <label className="text-xs text-muted-foreground">Bed area (sq ft)
              <Input id={`${inputId}-area`} inputMode="numeric" className="mt-1 h-8 w-28" value={areaText} onChange={(e) => setAreaText(e.target.value)} placeholder="e.g. 400" maxLength={5} />
            </label>
            <label className="text-xs text-muted-foreground">Edging (ft, optional)
              <Input inputMode="numeric" className="mt-1 h-8 w-28" value={edgeText} onChange={(e) => setEdgeText(e.target.value)} placeholder="auto" maxLength={4} />
            </label>
            <Button type="submit" size="sm" variant="outline" className="h-8">Price my bed</Button>
            {!sized && <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => applySize(SAMPLE_AREA, SAMPLE_EDGE)}>Start with a typical {SAMPLE_AREA} sq ft bed</Button>}
          </form>
          {sizeError && <p role="alert" className="mt-1.5 text-xs text-red-700">{sizeError}</p>}
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
            {pricing.lines.slice(0, 4).map((l) => <li key={l.sku}>{l.name}: {money(l.total)}</li>)}
          </ul>
        </div>
        <Button type="button" variant="brand" size="lg" onClick={requestDesigner} data-concierge-request>
          {handedOff ? "Brief added below" : "Get this quote"} <ArrowUpRight aria-hidden />
        </Button>
      </div>
    </Card>
  );
}
