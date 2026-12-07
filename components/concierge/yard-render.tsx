"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ImagePlus, Loader2, RefreshCw, Trash2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Compare } from "@/components/estimate/compare";
import { prepareImage } from "@/lib/client/images";
import { renderSignature, type BriefPhoto, type Design } from "@/lib/concierge/design";

type Sample = { key: string; src: string; label: string };
type Drawn = { url: string; signature: string; ticket: string; sourceIndex: number | null };
type Status = { kind: "idle" } | { kind: "drawing" } | { kind: "unavailable"; reason: string; notYard?: boolean };

const uploadMessage = (status?: number) =>
  status === 429 ? "Too many uploads right now. Give it a minute and try again."
  : status === 403 ? "We couldn't verify your browser. Refresh the page and try again."
  : status === 413 || status === 415 ? "That file didn't work. Try a JPEG or PNG photo."
  : "We couldn't upload that photo. Check your connection and try again.";

/**
 * The concierge's picture. With the visitor's own yard photo (or the example yard) it shows that
 * photo and, on request, the exact design drawn onto it by an image model. Until a photo is added
 * it shows `fallback`, a labeled sketch. The rendering is cached on the server by photo + design,
 * and the quote's estimate asks for the same one, so both pages show the same image.
 */
export function YardRender({ tenantId, design, samples, onPhoto, onRender, fallback }: {
  tenantId: string; design: Design; samples: readonly Sample[]; onPhoto: (photo: BriefPhoto | null) => void; onRender: (render: { signature: string; ticket: string } | null) => void; fallback: ReactNode;
}) {
  const [photo, setPhoto] = useState<BriefPhoto | null>(null);
  const [versions, setVersions] = useState<Drawn[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const attempted = useRef<string | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // With a photo added, the sheet can show either the yard or the plan.
  const [view, setView] = useState<"photo" | "plan">("photo");
  const drawing = useRef(false); // synchronous guard: one drawing at a time
  const input = useRef<HTMLInputElement>(null);
  const signature = JSON.stringify(renderSignature(design));
  const latestIndex = versions.length - 1;
  const currentIndex = selected ?? latestIndex;
  const latest = versions[latestIndex];
  const drawn = versions[currentIndex];
  const base = drawn?.sourceIndex == null ? null : versions[drawn.sourceIndex];
  const stale = Boolean(latest && latest.signature !== signature);

  function resetVersions() {
    setVersions([]);
    setSelected(null);
    attempted.current = null;
    onRender(null);
  }

  async function upload(blob: Blob, label: string, sample?: string) {
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("tenantId", tenantId);
      fd.set("file", new File([blob], "yard.jpg", { type: blob.type || "image/jpeg" }));
      fd.set("label", label);
      if (sample) fd.set("sample", sample);
      // Plain fetch so BotID can attach its proof.
      const res = await fetch("/api/quote/upload", { method: "POST", body: fd, signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(uploadMessage(res.status));
      const data = (await res.json()) as { id: string; url: string };
      const next = { id: data.id, url: data.url, label };
      setPhoto(next);
      setView("photo");
      resetVersions();
      setStatus({ kind: "idle" });
      onPhoto(next);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : uploadMessage());
    } finally {
      setBusy(false);
    }
  }

  async function pick(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/") && !/\.(heic|heif)$/i.test(file.name)) { setError("Add a photo of your yard (JPEG, PNG or WebP)."); return; }
    try { await upload(await prepareImage(file), file.name.replace(/\.[^.]+$/, "").slice(0, 40) || "My yard"); }
    catch (err) { setError(err instanceof Error ? err.message : uploadMessage()); }
    if (input.current) input.current.value = "";
  }

  async function useExample() {
    const s = samples[0];
    if (!s) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(s.src);
      if (!res.ok) throw new Error("Couldn't load the example yard.");
      await upload(await res.blob(), s.label, s.key);
    } catch (err) {
      setError(err instanceof Error ? err.message : uploadMessage());
      setBusy(false);
    }
  }

  const draw = useCallback(async (fromOriginal = false) => {
    if (!photo || drawing.current) return;
    drawing.current = true;
    const source = fromOriginal ? undefined : latest;
    const asked = signature;
    attempted.current = asked;
    setView("photo");
    setSelected(null);
    setStatus({ kind: "drawing" });
    try {
      const res = await fetch("/api/concierge/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId, photoId: photo.id, design, ...(source ? { sourceTicket: source.ticket } : {}) }),
        signal: AbortSignal.timeout(160_000), // a little past the route's 150 s limit
      });
      if (!res.ok) throw new Error(res.status === 403 ? "We couldn't verify your browser. Refresh the page and try again." : "");
      const data = (await res.json()) as { status: "ready" | "unavailable"; url?: string; renderTicket?: string; reason?: string; code?: string };
      if (data.status === "ready" && data.url && data.renderTicket) {
        const version = { url: data.url, signature: asked, ticket: data.renderTicket, sourceIndex: source ? latestIndex : null };
        setVersions((items) => [...items, version]);
        setSelected(null);
        onRender(version);
        setStatus({ kind: "idle" });
      }
      else setStatus({ kind: "unavailable", reason: data.reason || "The rendering isn't available right now.", notYard: data.code === "not_a_yard" });
    } catch (err) {
      const timedOut = err instanceof DOMException && (err.name === "TimeoutError" || err.name === "AbortError");
      setStatus({ kind: "unavailable", reason: timedOut ? "The drawing took too long." : err instanceof Error && err.message ? err.message : "We couldn't reach the drawing service." });
    } finally {
      drawing.current = false;
    }
  }, [photo, latest, latestIndex, signature, design, tenantId, onRender]);

  // A chat or material edit updates the plan immediately. Once there is a concept,
  // queue the newest design, never interrupt a running edit or loop on failures.
  useEffect(() => {
    if (!photo || !stale || status.kind === "drawing" || attempted.current === signature) return;
    const timer = setTimeout(() => void draw(), 650);
    return () => clearTimeout(timer);
  }, [photo, stale, status.kind, signature, draw]);

  function clear() {
    setPhoto(null);
    resetVersions();
    setStatus({ kind: "idle" });
    onPhoto(null);
  }

  const showPlan = !photo || view === "plan";

  return (
    <div>
      {photo && (
        <div className="flex items-center justify-between gap-3 px-1.5 pt-1 pb-2.5">
          <div role="tablist" aria-label="What to show" className="inline-flex rounded-full bg-[#ece7d6] p-0.5 text-[13px] font-medium">
            {(["photo", "plan"] as const).map((v) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} className={view === v ? "rounded-full bg-[#fffdf5] px-3.5 py-1.5 shadow-sm" : "rounded-full px-3.5 py-1.5 text-muted-foreground hover:text-foreground"}>
                {v === "photo" ? "Your yard" : "Plan"}
              </button>
            ))}
          </div>
          <Button type="button" size="sm" variant="ghost" onClick={clear} disabled={status.kind === "drawing"} className="text-muted-foreground"><Trash2 aria-hidden /> Remove photo</Button>
        </div>
      )}

      {showPlan && fallback}

      {photo && !showPlan && (
        <figure>
          {drawn ? (
            <Compare key={currentIndex} before={base?.url ?? photo.url} after={drawn.url} alt="Your yard"
              beforeLabel={base && drawn.sourceIndex !== null ? `Concept ${drawn.sourceIndex + 1}` : "Original photo"} afterLabel={`Concept ${currentIndex + 1}`} />
          ) : (
            <div className="relative aspect-[16/10] overflow-hidden rounded-[10px] bg-muted sm:aspect-[36/25]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.url} alt="Your yard photo" className="absolute inset-0 size-full object-cover" />
              <span className="absolute top-3 left-3 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur">Your photo</span>
              {status.kind === "drawing" && (
                <span className="absolute inset-0 grid place-items-center bg-[#13221a]/55 px-6 text-center text-sm font-medium text-white backdrop-blur-[2px]" role="status">
                  <span className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" aria-hidden /> Drawing your design on this photo. This can take up to a minute.</span>
                </span>
              )}
            </div>
          )}
          {versions.length > 1 && (
            <nav aria-label="Saved concepts" className="flex flex-wrap gap-2 px-1.5 pt-3">
              {versions.map((item, index) => (
                <Button key={`${index}:${item.url}`} type="button" size="sm" variant={currentIndex === index ? "brand" : "outline"}
                  aria-pressed={currentIndex === index} onClick={() => setSelected(index === latestIndex ? null : index)}>
                  Concept {index + 1}{index === latestIndex ? " · Latest" : ""}
                </Button>
              ))}
            </nav>
          )}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1.5 pt-3 pb-1.5">
            <figcaption className="min-w-0 flex-1 basis-64 text-[13px] leading-snug text-muted-foreground" aria-live="polite">
              {status.kind === "drawing" && drawn ? "Updating the latest concept. You can still look through your saved versions."
                : status.kind === "unavailable" ? status.notYard
                  ? <span role="alert" className="text-foreground">This photo doesn&apos;t look like a yard. Try a photo of the area you want designed. Your estimate still works without a rendering.</span>
                  : <span role="alert" className="text-foreground">Rendering unavailable: {status.reason} Your saved versions and estimate are unchanged.</span>
                : stale ? "The plan is updated. Your current concept stays visible while the next one is prepared."
                : drawn ? "Ask the concierge for your next change. Earlier concepts stay available."
                : "Your design isn't drawn on this photo yet."}
            </figcaption>
            {(!drawn || status.kind === "unavailable" || status.kind === "drawing") && (
              <Button type="button" variant="brand" onClick={() => void draw(status.kind === "unavailable" && status.reason.includes("expired"))} disabled={status.kind === "drawing"}>
                {status.kind === "drawing" ? <><Loader2 className="animate-spin" aria-hidden /> {drawn ? "Updating concept…" : "Drawing…"}</>
                  : status.kind === "unavailable" ? <><RefreshCw aria-hidden /> {status.reason.includes("expired") ? "Draw from original" : "Try again"}</>
                  : <><Wand2 aria-hidden /> Draw the first concept</>}
              </Button>
            )}
          </div>
        </figure>
      )}

      {!photo && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-2.5 pt-3.5 pb-2.5 sm:px-3.5">
          <div className="min-w-0">
            <p className="text-sm font-medium">See it on your own yard</p>
            <p className="text-[13px] text-muted-foreground">Add your photo, then draw your first concept. Keep refining it in the chat.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input ref={input} type="file" accept="image/*" className="sr-only" id={`yard-${tenantId}`} onChange={(e) => void pick(e.target.files)} />
            <Button type="button" variant="brand" disabled={busy} onClick={() => input.current?.click()}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ImagePlus aria-hidden />} Upload your yard photo
            </Button>
            {samples.length > 0 && <Button type="button" variant="outline" disabled={busy} onClick={() => void useExample()}>Try with an example yard</Button>}
          </div>
        </div>
      )}
      {error && <p role="alert" className="px-2.5 pb-2 text-[13px] text-red-700">{error}</p>}
    </div>
  );
}
