"use client";

// WALKTHROUGH: the Eve popup. A chat window on the storefront that runs the whole quote flow:
// the homeowner talks, adds a photo, and Eve acts through three tools (agent/tools/):
//   update_design  -> a freshly priced estimate card after every change
//   render_concept -> the design drawn on their own photo (before/after slider)
//   submit_quote   -> waits for the homeowner's Approve, then links the official estimate
// The token it gets from /api/concierge/token carries signed popup + business claims; without
// them the agent shows none of these tools (agent/lib/popup.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUp, Camera, CheckCircle2, Download, ExternalLink, Loader2, Maximize2, MessageCircle, Minimize2, RotateCcw, Sparkles, X } from "lucide-react";
import { useEveAgent, type EveMessage, type EveToolPart } from "eve/react";
import { Dialog } from "radix-ui";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DesignerReply } from "@/components/quote/designer-reply";
import { EveConceptCard, eveDownloadUrl, INITIAL_CONCEPT_EDITOR, type ConceptEditor } from "./eve-concept-card";
import { prepareImage } from "@/lib/client/images";
import { EVE_POPUP_SURFACE } from "@/lib/concierge/token";
import type { EveConcept } from "@/lib/estimate/eve-concept";
import { cn } from "@/lib/utils";

type Photo = { id: string; url: string; label: string };
type ConceptControls = {
  revisions: Record<string, EveConcept[]>;
  onView: (callId: string, trigger: HTMLButtonElement) => void;
  onChangeDesign?: (photoId?: string) => void;
};
const MAX_PHOTOS = 4;
const TURN_MAX = 500;
const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const STARTERS = ["Refresh my front bed", "I want a low-water, modern look", "More color and roses, please"];

export function EvePopup({ tenantId, business }: { tenantId: string; business: string }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [dialogContainer, setDialogContainer] = useState<HTMLDivElement | null>(null);
  const [draft, setDraft] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [revisions, setRevisions] = useState<Record<string, EveConcept[]>>({});
  const [conceptEditors, setConceptEditors] = useState<Record<string, ConceptEditor>>({});
  const [conceptOpen, setConceptOpen] = useState(false);
  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(null);
  const [designRevision, setDesignRevision] = useState<{ photoId?: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [answering, setAnswering] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const token = useRef<{ value: string; at: number } | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const stickToLatest = useRef(true);
  const fileInput = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const sizeButton = useRef<HTMLButtonElement>(null);
  const conceptBack = useRef<HTMLButtonElement>(null);
  const conceptTrigger = useRef<HTMLButtonElement>(null);
  const conceptPane = useRef<HTMLDivElement>(null);
  const dialogTitle = useRef<HTMLHeadingElement>(null);

  const attachLog = useCallback((element: HTMLDivElement | null) => {
    log.current = element;
    if (!element || !stickToLatest.current) return;
    requestAnimationFrame(() => {
      if (log.current === element) element.scrollTop = element.scrollHeight;
    });
  }, []);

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
  const rendered = agent.messages.flatMap((message) => message.parts.flatMap((part) => {
    const concept = part.type === "tool" ? completedConcept(part) : null;
    return part.type === "tool" && concept ? [{ callId: part.callId, ...concept }] : [];
  }));
  const activeConcept = rendered.find((concept) => concept.callId === selectedConceptId) ?? rendered.at(-1);
  const wide = open && expanded;
  const viewingConcept = Boolean(conceptOpen && activeConcept);
  const concepts: ConceptControls = {
    revisions,
    onView(callId, trigger) {
      conceptTrigger.current = trigger;
      setSelectedConceptId(callId);
      setConceptOpen(true);
      requestAnimationFrame(() => {
        conceptPane.current?.scrollTo({ top: 0 });
        if (conceptBack.current?.getClientRects().length) conceptBack.current.focus();
        else conceptPane.current?.focus();
      });
    },
    onChangeDesign: inputDisabled ? undefined : (photoId) => {
      setDesignRevision({ photoId });
      setConceptOpen(false);
      requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
    },
  };

  useEffect(() => {
    if (log.current && stickToLatest.current) log.current.scrollTop = log.current.scrollHeight;
  }, [agent.messages, busy, open, notice, viewingConcept, wide]);

  // Image edits made in chat go onto the latest estimate Eve sent, so its page shows them too.
  // The server only accepts edits of photos that are on that quote, and repeats change nothing.
  // Walk the chat in order: the estimate gets the edits of the concept drawn most recently before
  // it was sent, so a later estimate for a changed design doesn't inherit an older design's edits.
  let latestEstimate: string | undefined;
  let conceptForEstimate: string | undefined;
  let lastConcept: string | undefined;
  for (const message of agent.messages) for (const part of message.parts) {
    if (part.type !== "tool" || part.state !== "completed") continue;
    if (part.name === "render_concept" && completedConcept(part)) lastConcept = part.callId;
    if (part.name !== "submit_quote") continue;
    const out = part.output as { ok?: boolean; estimateUrl?: string } | undefined;
    const token = out?.ok ? out.estimateUrl?.match(/^\/e\/([a-z0-9]+)$/)?.[1] : undefined;
    if (token) { latestEstimate = token; conceptForEstimate = lastConcept; }
  }
  const editTokens = (conceptForEstimate ? revisions[conceptForEstimate] ?? [] : [])
    .flatMap((version) => version.editToken ? [version.editToken] : []).slice(-8);
  const editKey = latestEstimate && editTokens.length ? `${latestEstimate}|${editTokens.join(",")}` : null;
  const savedEdits = useRef<string | null>(null);
  const [attachRetry, setAttachRetry] = useState(0);
  useEffect(() => { setAttachRetry(0); }, [editKey]);
  useEffect(() => {
    if (!editKey || savedEdits.current === editKey) return;
    savedEdits.current = editKey;
    const [estimateToken] = editKey.split("|");
    // A temporary failure is retried a few times with backoff; the server ignores repeats.
    const retry = () => {
      if (savedEdits.current !== editKey) return;
      savedEdits.current = null;
      if (attachRetry < 3) window.setTimeout(() => setAttachRetry((n) => n + 1), 2000 * 2 ** attachRetry);
    };
    void fetch("/api/eve/concept/attach", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ estimateToken, editTokens }),
    }).then((response) => { if (!response.ok && response.status >= 500) retry(); }).catch(retry);
  // editTokens is captured by editKey.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editKey, attachRetry]);

  async function send(raw: string, photoList = photos, fromComposer = false) {
    const text = raw.trim().slice(0, TURN_MAX);
    if (!text) return;
    stickToLatest.current = true;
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
          conceptShown: rendered.length > 0,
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
    setConceptEditors({});
    setConceptOpen(false);
    setSelectedConceptId(null);
    setDesignRevision(null);
    setNotice(null);
  }

  function close() {
    setOpen(false);
    requestAnimationFrame(() => launcher.current?.focus({ preventScroll: true }));
  }

  function backToChat() {
    setConceptOpen(false);
    requestAnimationFrame(() => {
      if (conceptTrigger.current?.isConnected) conceptTrigger.current.focus({ preventScroll: true });
      else dialogTitle.current?.focus({ preventScroll: true });
    });
  }

  const workspace = (
    <>
      <header className="flex h-[3.75rem] shrink-0 items-center gap-3 border-b bg-card px-3.5 sm:px-5">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-brand-foreground"><Sparkles className="size-4" aria-hidden /></span>
        {wide
          ? <Dialog.Title ref={dialogTitle} tabIndex={-1} className="min-w-0 flex-1 font-display text-xl leading-none font-semibold tracking-tight outline-none">Eve</Dialog.Title>
          : <h2 ref={dialogTitle} tabIndex={-1} className="min-w-0 flex-1 font-display text-xl leading-none font-semibold tracking-tight outline-none">Eve</h2>}
        <div className="flex items-center gap-0.5 text-muted-foreground">
          <Button type="button" variant="ghost" size="icon" onClick={restart} disabled={busy || uploading || sending || answering} aria-label="Start over" title="Start over"><RotateCcw aria-hidden /></Button>
          <Button ref={sizeButton} type="button" variant="ghost" size="icon" onClick={() => {
            stickToLatest.current = true;
            setExpanded((value) => !value);
          }} aria-expanded={wide}
            aria-label={wide ? "Restore Eve window" : "Expand Eve window"} title={wide ? "Restore Eve window" : "Expand Eve window"}>
            {wide ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
          </Button>
          <Button type="button" variant="ghost" size="icon" onClick={close} aria-label="Close Eve" title="Close Eve"><X aria-hidden /></Button>
        </div>
      </header>

      <div className={cn("flex min-h-0 flex-1", wide && activeConcept && "lg:grid lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]")}>
        <section aria-label="Design chat" className={cn("min-h-0 min-w-0 flex-1 flex-col", viewingConcept ? "hidden" : "flex", wide && "lg:flex")}>
          <div ref={attachLog} role="log" aria-label="Conversation with Eve" aria-live="polite"
            onScroll={(event) => {
              const el = event.currentTarget;
              stickToLatest.current = el.scrollHeight - el.scrollTop - el.clientHeight < 72;
            }}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div className="mx-auto max-w-xl space-y-3 px-3.5 py-4 text-sm sm:px-5">
              <Bubble who="eve"><p>Hi, I&apos;m Eve. Tell me what you&apos;d like to change in your yard. I can sketch it on your photo and estimate the cost.</p></Bubble>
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
          </div>

          <footer className="shrink-0 border-t bg-card px-3.5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
            <div className="mx-auto max-w-xl">
              {photos.length > 0 && (
                <ul aria-label="Your photos" className="mb-2 flex gap-2">
                  {photos.map((p) => <li key={p.id}>
                    <a href={eveDownloadUrl(p.url)} download aria-label={`Download ${p.label}`} title={`Download ${p.label}`}
                      className="relative block rounded-md outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt={p.label} className="size-10 rounded-md border object-cover" />
                      <span className="absolute right-0 bottom-0 rounded-tl-md rounded-br-md bg-black/75 p-0.5 text-white"><Download className="size-3" aria-hidden /></span>
                    </a>
                  </li>)}
                </ul>
              )}
              <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addPhoto(f); }} />
              {designRevision && <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-brand-soft/70 px-3 py-1 text-xs font-medium">
                Revising the current design
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => setDesignRevision(null)} aria-label="Cancel design revision"><X aria-hidden /></Button>
              </div>}
              <div className="flex items-end gap-1.5 rounded-xl border bg-background/55 p-1 focus-within:ring-2 focus-within:ring-ring/40">
                <Button type="button" variant="ghost" size="icon" onClick={() => fileInput.current?.click()} disabled={inputDisabled || photos.length >= MAX_PHOTOS} aria-label="Add a yard photo" title="Add a yard photo">
                  {uploading ? <Loader2 className="animate-spin" aria-hidden /> : <Camera aria-hidden />}
                </Button>
                <label htmlFor="eve-popup-input" className="sr-only">Message Eve</label>
                <Textarea ref={input} id="eve-popup-input" rows={1} value={draft} maxLength={TURN_MAX} placeholder={designRevision ? "Describe your design change…" : "Message Eve…"}
                  className="max-h-24 min-h-10 resize-none border-0 bg-transparent px-1 py-2.5 shadow-none focus-visible:ring-0"
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                    e.preventDefault();
                    if (!inputDisabled) void send(draft, photos, true);
                  }} />
                <Button type="button" variant="brand" size="icon" className="rounded-lg"
                  onClick={() => void send(draft, photos, true).finally(() => input.current?.focus({ preventScroll: true }))}
                  disabled={inputDisabled || !draft.trim()} aria-label="Send to Eve"><ArrowUp aria-hidden /></Button>
              </div>
            </div>
          </footer>
        </section>

        {activeConcept && (
          <div ref={conceptPane} role="region" aria-label="Concept viewer" tabIndex={-1}
            className={cn("min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain bg-background/80 px-3.5 pt-4 pb-5 outline-none sm:px-6 sm:pt-5",
              viewingConcept ? "block" : "hidden", wide && "lg:block lg:border-l lg:px-7 lg:pt-6")}>
            <Button ref={conceptBack} type="button" variant="ghost" size="sm" className={cn("mb-3 -ml-2", wide && "lg:hidden")} onClick={backToChat}>
              <ArrowLeft aria-hidden /> Back to chat
            </Button>
            <EveConceptCard key={activeConcept.callId} initial={activeConcept} revisions={revisions[activeConcept.callId] ?? []}
              editor={conceptEditors[activeConcept.callId] ?? INITIAL_CONCEPT_EDITOR}
              onEditorChange={(change) => setConceptEditors((current) => ({
                ...current, [activeConcept.callId]: { ...(current[activeConcept.callId] ?? INITIAL_CONCEPT_EDITOR), ...change },
              }))}
              onRevision={(concept) => setRevisions((current) => {
                const versions = current[activeConcept.callId] ?? [];
                if (versions.some((version) => version.url === concept.url)) return current;
                return { ...current, [activeConcept.callId]: [...versions, concept] };
              })}
              onChangeDesign={concepts.onChangeDesign && (() => concepts.onChangeDesign?.(activeConcept.photoId))} />
          </div>
        )}
      </div>
    </>
  );

  return (
    <>
      <div ref={setDialogContainer} />
      {!wide && <div className="fixed right-3 bottom-3 z-40 sm:right-6 sm:bottom-6">
        {open ? (
          <section aria-label="Chat with Eve" onKeyDown={(event) => {
            if (event.key !== "Escape" || event.defaultPrevented) return;
            if (viewingConcept) backToChat();
            else close();
          }} className="flex h-[min(630px,calc(100dvh-1.5rem))] w-[min(410px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-2xl sm:h-[min(630px,calc(100dvh-3rem))]">
            {workspace}
          </section>
        ) : (
          <Button ref={launcher} type="button" variant="brand" className="h-12 rounded-full px-5 shadow-lg" onClick={() => {
            stickToLatest.current = true;
            setOpen(true);
            requestAnimationFrame(() => dialogTitle.current?.focus({ preventScroll: true }));
          }} aria-label="Chat with Eve">
            <MessageCircle aria-hidden /><span className="font-semibold">Ask Eve</span>
          </Button>
        )}
      </div>}
      <Dialog.Root open={wide} onOpenChange={(next) => { if (!next) close(); }}>
        <Dialog.Portal container={dialogContainer}>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/55 backdrop-blur-[3px]" />
          <Dialog.Content aria-describedby={undefined}
            onOpenAutoFocus={(event) => { event.preventDefault(); dialogTitle.current?.focus(); }}
            onEscapeKeyDown={(event) => {
              // Below lg the concept replaces the chat; Escape steps back to the chat before closing Eve.
              if (!viewingConcept || !conceptBack.current?.getClientRects().length) return;
              event.preventDefault();
              backToChat();
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              requestAnimationFrame(() => (sizeButton.current ?? launcher.current)?.focus({ preventScroll: true }));
            }}
            className="fixed inset-0 z-[51] mx-auto flex h-dvh w-full flex-col overflow-hidden bg-card text-card-foreground shadow-2xl outline-none sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-[min(760px,calc(100dvh-3rem))] sm:w-[min(700px,calc(100vw-3rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border lg:w-[min(1120px,calc(100vw-4rem))]">
            {workspace}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

function waitingOnApproval(messages: readonly EveMessage[]) {
  return messages.some((m) => m.parts.some((p) => p.type === "tool" && p.state === "approval" && p.interaction?.status === "open"));
}

function completedConcept(part: EveToolPart): (EveConcept & { photoId?: string }) | null {
  if (part.name !== "render_concept" || part.state !== "completed") return null;
  const output = part.output as (Partial<EveConcept> & { status?: string; photoId?: string }) | undefined;
  if (output?.status !== "ready" || !output.url || !output.beforeUrl) return null;
  return { url: output.url, beforeUrl: output.beforeUrl, editToken: output.editToken, photoId: output.photoId };
}

function Bubble({ who, children }: { who: "eve" | "you"; children: React.ReactNode }) {
  return (
    <div className={cn("w-fit max-w-[92%] rounded-2xl px-3.5 py-2.5 leading-relaxed break-words",
      who === "you" ? "ml-auto rounded-br-sm bg-brand text-brand-foreground" : "rounded-bl-sm bg-secondary/70")}>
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
    const ready = completedConcept(part);
    if (ready) {
      const thumbnail = concepts.revisions[part.callId]?.at(-1)?.url ?? ready.url;
      return (
        <button type="button" onClick={(event) => concepts.onView(part.callId, event.currentTarget)} aria-label="View yard concept"
          className="flex w-full items-center gap-3 rounded-xl border bg-card p-2 text-left transition-colors hover:border-brand/40 focus-visible:ring-2 focus-visible:ring-ring">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbnail} alt="" className="h-13 w-17 shrink-0 rounded-md border object-cover" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium text-foreground">Yard concept</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">View and edit</span>
          </span>
          <ArrowRight className="mr-2 size-4 shrink-0 text-brand" aria-hidden />
        </button>
      );
    }
    const out = part.output as { reason?: string } | undefined;
    if (part.state !== "completed" || !out) return null;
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
      {onChangeDesign && <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => onChangeDesign()}>Revise estimate</Button>}
    </div>
  );
}
