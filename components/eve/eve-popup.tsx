"use client";

// WALKTHROUGH: the Eve popup. A chat window on the storefront that runs the whole quote flow:
// the homeowner talks, adds a photo, and Eve acts through three tools (agent/tools/):
//   update_design  -> a freshly priced estimate card after every change
//   render_concept -> the design drawn on their own photo (before/after slider)
//   submit_quote   -> waits for the homeowner's Approve, then links the official estimate
// The token it gets from /api/concierge/token carries signed popup + business claims; without
// them the agent shows none of these tools (agent/lib/popup.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Camera, CheckCircle2, Download, ExternalLink, Loader2, Maximize2, MessageCircle, Minimize2, RotateCcw, Sparkles, X } from "lucide-react";
import { useEveAgent, type EveMessage, type EveToolPart } from "eve/react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DesignerReply } from "@/components/quote/designer-reply";
import { EveConceptCard, eveDownloadUrl } from "./eve-concept-card";
import { prepareImage } from "@/lib/client/images";
import { EVE_POPUP_SURFACE } from "@/lib/concierge/token";
import type { EveConcept } from "@/lib/estimate/eve-concept";
import { cn } from "@/lib/utils";

type Photo = { id: string; url: string; label: string };
type ConceptControls = {
  revisions: Record<string, EveConcept[]>;
  onRevision: (callId: string, concept: EveConcept) => void;
  onChangeDesign?: (photoId?: string) => void;
};
const MAX_PHOTOS = 4;
const TURN_MAX = 500;
const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const STARTERS = ["Refresh my front bed", "I want a low-water, modern look", "More color and roses, please"];

export function EvePopup({ tenantId, business }: { tenantId: string; business: string }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [revisions, setRevisions] = useState<Record<string, EveConcept[]>>({});
  const [designRevision, setDesignRevision] = useState<{ photoId?: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [answering, setAnswering] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const token = useRef<{ value: string; at: number } | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const getToken = useCallback(async () => {
    const cached = token.current;
    if (cached && Date.now() - cached.at < 10 * 60_000) return cached.value;
    const res = await fetch("/api/concierge/token", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ surface: EVE_POPUP_SURFACE, tenantId }), signal: AbortSignal.timeout(8_000),
    });
    const body = (await res.json().catch(() => ({}))) as { token?: string };
    if (!res.ok || !body.token) throw new Error("Eve is unavailable");
    token.current = { value: body.token, at: Date.now() };
    return body.token;
  }, [tenantId]);

  const agent = useEveAgent({ auth: { bearer: getToken } });
  const busy = agent.status !== "idle";
  const approvalOpen = waitingOnApproval(agent.messages);
  const toolStatusVisible = agent.messages.some((message) => message.parts.some((part) => part.type === "tool" && toolStatus(part)));
  const inputDisabled = busy || uploading || sending || answering || approvalOpen;
  const conceptShown = agent.messages.some((m) => m.parts.some((p) =>
    p.type === "tool" && p.name === "render_concept" && p.state === "completed" &&
    (p.output as { status?: string } | undefined)?.status === "ready",
  ));
  const wide = open && expanded;
  const concepts: ConceptControls = {
    revisions,
    onRevision(callId, concept) {
      setRevisions((current) => {
        const versions = current[callId] ?? [];
        if (versions.some((version) => version.url === concept.url)) return current;
        return { ...current, [callId]: [...versions, concept] };
      });
    },
    onChangeDesign: inputDisabled ? undefined : (photoId) => {
      setDesignRevision({ photoId });
      input.current?.focus({ preventScroll: true });
    },
  };

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [agent.messages, busy, open, notice]);

  async function send(raw: string, photoList = photos, fromComposer = false) {
    const text = raw.trim().slice(0, TURN_MAX);
    if (!text) return;
    if (fromComposer) setDraft("");
    setSending(true);
    setNotice(null);
    try {
      await getToken();
      await agent.send(text, {
        clientContext: {
          surface: "eve popup",
          business,
          photos: photoList.map((p) => ({ photoId: p.id, label: p.label })),
          conceptShown,
          ...(fromComposer && designRevision ? { designRevision } : {}),
        },
      });
      if (fromComposer) setDesignRevision(null);
    } catch {
      if (fromComposer) setDraft((current) => current || raw);
      setNotice("Eve couldn't be reached. Try again in a moment, or use the project planner on this page.");
    } finally {
      setSending(false);
    }
  }

  async function addPhoto(file: File) {
    if (inputDisabled || photos.length >= MAX_PHOTOS) return;
    setUploading(true);
    setNotice(null);
    try {
      await getToken();
      const fd = new FormData();
      fd.set("file", await prepareImage(file));
      fd.set("tenantId", tenantId);
      fd.set("surface", EVE_POPUP_SURFACE);
      fd.set("label", file.name.replace(/\.[^.]+$/, "").slice(0, 40) || "My yard");
      const res = await fetch("/api/quote/upload", { method: "POST", body: fd });
      const body = (await res.json().catch(() => ({}))) as { id?: string; url?: string; error?: string };
      if (!res.ok || !body.id || !body.url) throw new Error(body.error ?? "Upload failed");
      const next = [...photos, { id: body.id, url: body.url, label: file.name.slice(0, 40) || "My yard" }];
      setPhotos(next);
      await send(next.length === 1 ? "I added a photo of my yard." : "I added another photo.", next);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "That photo couldn't be uploaded.");
    } finally {
      setUploading(false);
    }
  }

  async function answer(interactionId: string, optionId: string) {
    if (answering) return;
    setAnswering(true);
    setNotice(null);
    try {
      await getToken();
      await agent.respond([{ interactionId, optionId }]);
    } catch {
      setNotice("That answer didn't go through. Try again.");
    } finally {
      setAnswering(false);
    }
  }

  function restart() {
    agent.newSession();
    setDraft("");
    setPhotos([]);
    setRevisions({});
    setDesignRevision(null);
    setNotice(null);
  }

  return (
    <div className={cn("fixed z-40 flex flex-col items-end gap-3", wide ? "inset-0 sm:inset-auto sm:right-6 sm:bottom-6" : "right-4 bottom-4 sm:right-6 sm:bottom-6")}>
      {open && (
        <section aria-label="Chat with Eve" className={cn("flex flex-col overflow-hidden border bg-card text-card-foreground shadow-2xl", wide
          ? "h-dvh w-full sm:h-[min(900px,calc(100dvh-3rem))] sm:w-[min(880px,calc(100vw-3rem))] sm:rounded-2xl"
          : "h-[min(640px,calc(100dvh-6rem))] w-[min(410px,calc(100vw-2rem))] rounded-2xl")}>
          <header className="flex items-center gap-3 border-b bg-brand-soft/60 px-4 py-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-brand-foreground"><Sparkles className="size-4" aria-hidden /></span>
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold leading-tight">Eve</h2>
              <p className="truncate text-xs text-muted-foreground">Design your yard and get an estimate in chat</p>
            </div>
            <Button type="button" variant="ghost" size="icon" onClick={() => setExpanded((value) => !value)} aria-expanded={wide}
              aria-label={wide ? "Restore Eve window" : "Expand Eve window"} title={wide ? "Restore Eve window" : "Expand Eve window"}>
              {wide ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
            </Button>
            <Button type="button" variant="ghost" size="icon" onClick={restart} disabled={busy || uploading || sending || answering} aria-label="Start over" title="Start over"><RotateCcw aria-hidden /></Button>
            <Button type="button" variant="ghost" size="icon" onClick={() => setOpen(false)} aria-label="Close Eve"><X aria-hidden /></Button>
          </header>

          <div ref={log} role="log" aria-label="Conversation with Eve" aria-live="polite" className="flex-1 space-y-3 overflow-y-auto px-4 py-4 text-sm">
            <Bubble who="eve"><p>Hi, I&apos;m Eve. Tell me what you&apos;d like to change in your yard. I can sketch it on a photo of your home and price it from {business}&apos;s current rates.</p></Bubble>
            {agent.messages.length === 0 && (
              <div className="flex flex-wrap gap-1.5">
                {STARTERS.map((s) => <Button key={s} type="button" size="sm" variant="outline" className="h-auto min-h-8 whitespace-normal px-2.5 text-xs" disabled={inputDisabled} onClick={() => void send(s)}>{s}</Button>)}
              </div>
            )}
            {agent.messages.map((m) => <Message key={m.id} message={m} onAnswer={answer} answering={answering || busy} concepts={concepts} />)}
            {busy && !approvalOpen && !toolStatusVisible && <Status>Eve is working…</Status>}
            {notice && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">{notice}</p>}
            {!notice && agent.error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">Eve couldn&apos;t finish that request. Try again, or use the project planner on this page.</p>}
          </div>

          <footer className="border-t px-3 py-3">
            {photos.length > 0 && (
              <ul aria-label="Your photos" className="mb-2 flex gap-2">
                {photos.map((p) => <li key={p.id}>
                  <a href={eveDownloadUrl(p.url)} download aria-label={`Download ${p.label}`} title={`Download ${p.label}`}
                    className="relative block rounded-md outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.url} alt={p.label} className="size-12 rounded-md border object-cover" />
                    <span className="absolute right-0 bottom-0 rounded-tl-md rounded-br-md bg-black/75 p-1 text-white"><Download className="size-3" aria-hidden /></span>
                  </a>
                </li>)}
              </ul>
            )}
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addPhoto(f); }} />
            {designRevision && <div className="mb-2 flex items-center justify-between gap-2 rounded-md bg-brand-soft/70 px-3 py-1 text-xs font-medium">
              Revising the current design
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => setDesignRevision(null)} aria-label="Cancel design revision"><X aria-hidden /></Button>
            </div>}
            <div className="flex items-end gap-2">
              <Button type="button" variant="outline" size="icon" onClick={() => fileInput.current?.click()} disabled={inputDisabled || photos.length >= MAX_PHOTOS} aria-label="Add a yard photo" title="Add a yard photo">
                {uploading ? <Loader2 className="animate-spin" aria-hidden /> : <Camera aria-hidden />}
              </Button>
              <label htmlFor="eve-popup-input" className="sr-only">Message Eve</label>
              <Textarea ref={input} id="eve-popup-input" rows={1} value={draft} maxLength={TURN_MAX} placeholder={designRevision ? "Describe your design change…" : "Message Eve…"} className="max-h-28 min-h-9 resize-none"
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  if (!inputDisabled) void send(draft, photos, true);
                }} />
              <Button type="button" variant="brand" size="icon" onClick={() => void send(draft, photos, true).finally(() => input.current?.focus({ preventScroll: true }))} disabled={inputDisabled || !draft.trim()} aria-label="Send to Eve">
                <ArrowUp aria-hidden />
              </Button>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">Prices come from the crew&apos;s price list. Nothing is sent to the crew until you approve it.</p>
          </footer>
        </section>
      )}
      {!wide && <Button type="button" variant="brand" className="h-12 rounded-full px-5 shadow-lg" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={open ? "Close Eve" : "Chat with Eve"}>
        {open ? <X aria-hidden /> : <MessageCircle aria-hidden />} <span className="font-semibold">{open ? "Close" : "Ask Eve"}</span>
      </Button>}
    </div>
  );
}

function waitingOnApproval(messages: readonly EveMessage[]) {
  return messages.some((m) => m.parts.some((p) => p.type === "tool" && p.state === "approval" && p.interaction?.status === "open"));
}

function Bubble({ who, children }: { who: "eve" | "you"; children: React.ReactNode }) {
  return (
    <div className={cn("break-words rounded-lg px-3 py-2.5", who === "you" ? "ml-8 bg-brand-soft/80" : "mr-6 bg-secondary")}>
      <span className="sr-only">{who === "you" ? "You: " : "Eve: "}</span>
      {children}
    </div>
  );
}

function Message({ message, onAnswer, answering, concepts }: { message: EveMessage; onAnswer: (interactionId: string, optionId: string) => void; answering: boolean; concepts: ConceptControls }) {
  if (message.role === "user") {
    const text = message.parts.map((p) => (p.type === "text" ? p.text : "")).join("").trim();
    return text ? <Bubble who="you"><p className="whitespace-pre-line">{text}</p></Bubble> : null;
  }
  return (
    <>
      {message.parts.map((part, i) => {
        if (part.type === "text") return part.text.trim() ? <Bubble key={part.id ?? i} who="eve"><DesignerReply text={part.text} /></Bubble> : null;
        if (part.type === "tool") return <ToolCard key={part.callId} part={part} onAnswer={onAnswer} answering={answering} concepts={concepts} />;
        return null;
      })}
    </>
  );
}

type Estimate = { low: number; high: number; subtotal?: number; supplier?: string; lines?: { name: string; qty: number; unit: string; total: number }[] };

function toolStatus(part: EveToolPart) {
  if (part.name === "submit_quote" && part.state === "approval" && part.interaction?.status !== "open") return "Sending your answer…";
  if (part.state !== "streaming" && part.state !== "requested" && part.state !== "running") return null;
  switch (part.name) {
    case "update_design": return "Updating your estimate…";
    case "render_concept": return "Drawing the design on your photo…";
    case "submit_quote": return "Sending your request to the crew…";
    default: return null;
  }
}

function ToolCard({ part, onAnswer, answering, concepts }: { part: EveToolPart; onAnswer: (interactionId: string, optionId: string) => void; answering: boolean; concepts: ConceptControls }) {
  const progress = toolStatus(part);
  if (progress) return <Status>{progress}</Status>;
  if (part.name === "update_design") {
    const out = part.output as { change?: string; description?: string; estimate?: Estimate } | undefined;
    if (part.state !== "completed" || !out?.estimate) return null;
    return <EstimateCard title="Updated estimate" estimate={out.estimate} detail={out.description} onChangeDesign={concepts.onChangeDesign} />;
  }
  if (part.name === "render_concept") {
    const out = part.output as (Partial<EveConcept> & { status?: string; reason?: string; photoId?: string }) | undefined;
    if (part.state !== "completed" || !out) return null;
    if (out.status === "ready" && out.url && out.beforeUrl) {
      return <EveConceptCard initial={{ url: out.url, beforeUrl: out.beforeUrl, editToken: out.editToken }} revisions={concepts.revisions[part.callId] ?? []}
        onRevision={(concept) => concepts.onRevision(part.callId, concept)}
        onChangeDesign={concepts.onChangeDesign && (() => concepts.onChangeDesign?.(out.photoId))} />;
    }
    return <Status tone="muted">{out.reason ?? "The drawing isn't available right now."}</Status>;
  }
  if (part.name === "submit_quote") {
    const open = part.interaction?.status === "open" ? part.interaction : null;
    if (part.state === "approval" && open) {
      const options = open.request.options?.length ? open.request.options : [{ id: "approve", label: "Approve" }, { id: "deny", label: "Deny" }];
      return (
        <div className="mr-2 rounded-lg border-2 border-brand/50 bg-card px-3 py-3">
          <p className="font-medium">{open.request.prompt}</p>
          <p className="mt-1 text-xs text-muted-foreground">This saves your request for the crew and opens your estimate page.</p>
          <div className="mt-3 flex gap-2">
            {options.map((o) => {
              const yes = /approve|yes|allow|accept/i.test(o.id + o.label);
              return <Button key={o.id} type="button" size="sm" variant={yes ? "brand" : "outline"} disabled={answering} onClick={() => onAnswer(open.interactionId, o.id)}>{yes ? "Yes, send it" : "Not yet"}</Button>;
            })}
          </div>
        </div>
      );
    }
    if (part.state === "rejected" || part.state === "cancelled") return <Status tone="muted">Not sent. Keep designing, and ask whenever you want the estimate.</Status>;
    const out = part.output as { ok?: boolean; estimateUrl?: string; error?: string; estimate?: Estimate } | undefined;
    if (part.state !== "completed" || !out) return null;
    if (!out.ok || !out.estimateUrl) return <Status tone="muted">{out.error ?? "The request couldn't be sent."}</Status>;
    return (
      <div className="mr-2 rounded-lg border bg-brand-soft/40 px-3 py-3">
        <p className="flex items-center gap-2 font-medium"><CheckCircle2 className="size-4 text-brand" aria-hidden /> Sent to the crew</p>
        {out.estimate && <p className="mt-1 text-xs text-muted-foreground">First estimate {money(out.estimate.low)} to {money(out.estimate.high)}. The final price is confirmed on a site visit.</p>}
        <Button asChild size="sm" variant="brand" className="mt-3"><a href={out.estimateUrl} target="_blank" rel="noopener">Open my estimate <ExternalLink aria-hidden /></a></Button>
      </div>
    );
  }
  return null;
}

function Status({ children, tone }: { children: React.ReactNode; tone?: "muted" }) {
  return <p className={cn("flex items-center gap-2 text-xs", tone === "muted" ? "text-muted-foreground" : "text-foreground/80")}>{tone !== "muted" && <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden />}{children}</p>;
}

function EstimateCard({ title, estimate, detail, onChangeDesign }: { title: string; estimate: Estimate; detail?: string; onChangeDesign?: () => void }) {
  return (
    <div className="mr-2 rounded-lg border bg-card px-3 py-3">
      <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{title}</p>
      <p className="mt-0.5 font-display text-2xl font-semibold">{money(estimate.low)} – {money(estimate.high)}</p>
      {detail && <p className="mt-1 text-xs text-muted-foreground first-letter:uppercase">{detail}</p>}
      {estimate.lines?.length ? (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer font-medium">{estimate.lines.length} priced lines{estimate.supplier ? ` · ${estimate.supplier}` : ""}</summary>
          <ul className="mt-2 space-y-1">
            {estimate.lines.map((l) => <li key={l.name} className="flex justify-between gap-3"><span>{l.name} <span className="text-muted-foreground">({l.qty} {l.unit})</span></span><span className="tabular-nums">{money(l.total)}</span></li>)}
          </ul>
        </details>
      ) : null}
      {onChangeDesign && <Button type="button" size="sm" variant="outline" className="mt-3" onClick={onChangeDesign}>Revise estimate</Button>}
    </div>
  );
}
