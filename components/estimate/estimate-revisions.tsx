"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Clock3, ImageOff, Layers3, Loader2, PencilRuler } from "lucide-react";
import { DesignerConcierge } from "@/components/concierge/designer-concierge";
import { DesignPreview } from "@/components/concierge/design-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { areaOf, STONE_LABELS, type Design } from "@/lib/concierge/design";
import type { EstimateRevision, EstimateRevisionHistory } from "@/lib/estimate/revision-types";
import type { EstimateView } from "@/lib/estimate/types";
import { money } from "@/lib/utils";
import { Compare } from "./compare";

const original = "original";
const formatDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" });

function conciseDesign(design: Design): string {
  const style = design.style === "artist" ? "Artistic" : design.style === "modern" ? "Modern" : "Classic";
  return `${style} · ${design.mulch} mulch · ${design.planting === "roses" ? "shrub roses" : "clipped hedges"} · ${STONE_LABELS[design.stones]} · ${areaOf(design).toLocaleString("en-US")} sq ft`;
}

function estimateContext(view: EstimateView): string[] {
  const skus = view.pricing?.lines.map((line) => line.sku) ?? [];
  const categories: [RegExp, string][] = [
    [/^MULCH-/, "mulch"], [/^EDGE-/, "edging"], [/^(PLANT|ROSE|HEDGE|BLOOM|TREE)-/, "planting"],
    [/^(FLAG|STONE|ROCK|GRANITE)-/, "stonework"], [/^(MOW|TRIM)-/, "yard maintenance"], [/^(IRR|DRIP)-/, "irrigation"],
    [/^LIGHT-/, "lighting"],
  ];
  return categories.filter(([key]) => skus.some((sku) => key.test(sku))).map(([, label]) => label);
}

function ordered(revisions: EstimateRevision[]) {
  return [...revisions].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export function EstimateRevisions({ view }: { view: EstimateView }) {
  const id = useId();
  const [history, setHistory] = useState<EstimateRevisionHistory | null>(null);
  const [current, setCurrent] = useState(original);
  const [reference, setReference] = useState(original);
  const [editor, setEditor] = useState<{ version: string; build: number; design: Design | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedDesign, setSavedDesign] = useState<Design | null>(null);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const editorRef = useRef<HTMLDivElement>(null);
  const galleryRef = useRef<HTMLDivElement>(null);
  function moveTo(node: HTMLElement | null) {
    node?.focus({ preventScroll: true });
    node?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }
  const busy = useRef(false);
  const endpoint = `/api/estimate/${view.token}/revisions`;

  const refresh = useCallback(async () => {
    const res = await fetch(endpoint, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error("Couldn’t load saved concepts.");
    const data = (await res.json()) as EstimateRevisionHistory;
    setHistory({ ...data, revisions: ordered(data.revisions) });
    return data;
  }, [endpoint]);

  useEffect(() => {
    let live = true;
    void refresh().catch(() => { if (live) setFailure("Couldn’t load saved concepts. Try again."); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [refresh]);

  const revisions = history?.revisions ?? [];
  const hasPending = revisions.some((revision) => revision.render.status === "pending");
  useEffect(() => {
    if (!hasPending) return;
    const t = window.setInterval(() => { void refresh().catch(() => undefined); }, 5_000);
    return () => window.clearInterval(t);
  }, [hasPending, refresh]);

  const active = revisions.find((revision) => revision.id === current);
  const number = revisions.findIndex((revision) => revision.id === current) + 2;
  const originalPhoto = view.photos[0];
  const originalRender = originalPhoto ? view.renders.find((render) => render.index === originalPhoto.index) : view.renders[0];
  const firstDesign = active?.design ?? history?.baseDesign ?? null;
  const baseNumber = editor?.version === original ? 1 : revisions.findIndex((revision) => revision.id === editor?.version) + 2;

  function openEditor() {
    setFailure("");
    setNotice("");
    setSavedDesign(null);
    setEditor((previous) => ({ version: current, build: (previous?.build ?? 0) + 1, design: firstDesign }));
    window.requestAnimationFrame(() => moveTo(editorRef.current));
  }

  async function save(design: Design) {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setFailure("");
    setNotice(originalPhoto ? "Saving your concept and rendering it on the original photo…" : "Saving your concept…");
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ design }),
        signal: AbortSignal.timeout(165_000),
      });
      if (!res.ok) {
        if (res.status === 409) void refresh().catch(() => undefined);
        const data = await res.json().catch(() => null) as { error?: string } | null;
        throw new Error(data?.error || "Couldn’t save the concept. Your earlier versions are still here.");
      }
      const { revision } = (await res.json()) as { revision: EstimateRevision };
      setHistory((prev) => ({
        baseDesign: prev?.baseDesign ?? null,
        revisions: ordered([...(prev?.revisions ?? []).filter((item) => item.id !== revision.id), revision]),
      }));
      setCurrent(revision.id);
      setSavedDesign(revision.design);
      setNotice(revision.render.status === "unavailable" ? "Concept saved. The rendering wasn’t available; the price and plan are still here." : "Concept saved. Your earlier versions are still here.");
      window.requestAnimationFrame(() => moveTo(galleryRef.current));
    } catch (e) {
      setFailure(e instanceof DOMException && e.name === "TimeoutError"
        ? "The rendering is taking longer than expected. Check the version list before trying again."
        : e instanceof Error ? e.message : "Couldn’t save the concept.");
      setNotice("");
      void refresh().catch(() => undefined);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const versionName = active ? `Version ${number}` : "Original estimate";
  const referenceVersion = reference === current ? undefined : revisions.find((revision) => revision.id === reference && revision.render.status === "ready");
  const compareBefore = referenceVersion?.render.url ?? originalRender?.url ?? originalPhoto?.url;
  const referenceLabel = referenceVersion ? `Version ${revisions.indexOf(referenceVersion) + 2}` : originalRender ? "Original concept" : "Original photo";
  const contextualScope = estimateContext(view);

  return (
    <section id="concept-library" className="mt-12 scroll-mt-6 border-t pt-9 sm:mt-16 sm:pt-12" aria-labelledby={`${id}-heading`}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="flex items-center gap-2 font-mono text-xs font-semibold tracking-[.14em] text-brand uppercase"><Layers3 className="size-4" aria-hidden /> Concept library</p>
          <h2 id={`${id}-heading`} className="mt-2 font-display text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">Explore a different direction.</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">Ask the designer what to change, try a new look, and save it beside the first estimate. Each version keeps its own price and planting plan, plus a rendering when one is available.</p>
        </div>
        <Button type="button" variant="brand" onClick={openEditor} disabled={loading || !history || saving || hasPending}>
          <PencilRuler aria-hidden /> {editor?.version === current ? "Reset editor to this version" : "Edit this concept"}
        </Button>
      </div>

      <div className="mt-6 flex flex-wrap gap-2" aria-label="Saved design versions">
        {[{ key: original, label: "Original estimate" }, ...revisions.map((version, i) => ({ key: version.id, label: `Version ${i + 2}` }))].map((version) => (
          <Button key={version.key} type="button" size="sm" variant={current === version.key ? "brand" : "outline"} aria-pressed={current === version.key} onClick={() => setCurrent(version.key)}>{version.label}</Button>
        ))}
      </div>

      {loading && <p className="mt-4 text-sm text-muted-foreground" role="status">Loading saved concepts…</p>}
      {!history && !loading && <Button type="button" size="sm" className="mt-4" variant="outline" onClick={() => {
        setFailure("");
        setLoading(true);
        void refresh().catch(() => setFailure("Couldn’t load saved concepts. Try again.")).finally(() => setLoading(false));
      }}>Retry loading concepts</Button>}

      {history && (
        <div ref={galleryRef} tabIndex={-1} className="mt-4 grid scroll-mt-6 gap-5 rounded-2xl border bg-card p-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring sm:p-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]" role="group" aria-label={versionName}>
          <div>
            {active?.render.status === "ready" && active.render.url && compareBefore ? (
              <>
                <Compare key={`${active.id}:${compareBefore}`} before={compareBefore} after={active.render.url} alt="Landscape concept comparison" beforeLabel={referenceLabel} afterLabel={versionName} />
                {revisions.some((revision) => revision.id !== current && revision.render.status === "ready") && (
                  <label className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    Compare with
                    <select className="rounded-md border bg-background px-2 py-1.5 text-foreground" value={referenceVersion?.id ?? original} onChange={(e) => setReference(e.target.value)}>
                      <option value={original}>{originalRender ? "Original concept" : "Original photo"}</option>
                      {revisions.map((revision, i) => revision.id !== current && revision.render.status === "ready" ? <option key={revision.id} value={revision.id}>Version {i + 2}</option> : null)}
                    </select>
                  </label>
                )}
                <p className="mt-2 text-xs text-muted-foreground">Drag the slider or use the arrow keys to compare.</p>
              </>
            ) : (active?.render.url || (!active && (originalRender?.url ?? originalPhoto?.url))) ? (
              <figure>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={active?.render.url ?? originalRender?.url ?? originalPhoto?.url} alt={`${versionName} landscape reference`} className="aspect-[16/10] w-full rounded-xl object-cover" />
                <figcaption className="mt-2 text-xs text-muted-foreground">{active || originalRender ? "Illustrative concept, not finished work." : "Original yard photo."}</figcaption>
              </figure>
            ) : active ? (
              <figure className="overflow-hidden rounded-xl border bg-muted/30 p-2">
                <DesignPreview design={active.design} />
                <figcaption className="flex items-center gap-2 p-2 text-xs text-muted-foreground">
                  {active.render.status === "pending" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <ImageOff className="size-3.5" aria-hidden />}
                  {active.render.status === "pending" ? "Drawing this concept on the original photo…" : active.render.status === "unavailable" ? "A photo rendering couldn’t be made. The planting plan is saved." : "Planting plan. No yard photo was included."}
                </figcaption>
              </figure>
            ) : (
              <p className="flex min-h-32 items-center justify-center gap-2 rounded-xl border border-dashed bg-muted/40 p-4 text-sm text-muted-foreground"><ImageOff className="size-4" aria-hidden />No yard photo rendering for the original estimate.</p>
            )}
          </div>
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{versionName}</Badge>
              {active && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Clock3 className="size-3.5" aria-hidden />{formatDate.format(new Date(active.createdAt))} CT</span>}
            </div>
            {active ? (
              <>
                <p className="text-sm text-muted-foreground">{conciseDesign(active.design)}</p>
                <div>
                  <p className="text-xs text-muted-foreground">Estimated range for this concept</p>
                  <p className="mt-0.5 font-display text-3xl font-semibold tracking-tight tabular-nums">{money(active.pricing.low)} <span className="text-lg font-normal text-muted-foreground">to</span> {money(active.pricing.high)}</p>
                </div>
                <details className="rounded-lg border p-3">
                  <summary className="cursor-pointer text-sm font-medium focus-visible:outline-ring">See the {active.pricing.lines.length} priced items</summary>
                  <ul className="mt-3 space-y-2">
                    {active.pricing.lines.map((line) => <li key={line.sku} className="flex justify-between gap-3 text-sm"><span>{line.name} <span className="text-xs text-muted-foreground">× {line.qty}</span></span><span className="shrink-0 tabular-nums">{money(line.total)}</span></li>)}
                  </ul>
                </details>
              </>
            ) : (
              <>
                {view.draft?.concept.title && <p className="text-sm font-medium">{view.draft.concept.title}</p>}
                <p className="text-sm text-muted-foreground">{view.draft?.concept.description ?? "The original estimate stays unchanged when you save a new concept."}</p>
                {view.pricing && <p className="font-display text-3xl font-semibold tracking-tight tabular-nums">{money(view.pricing.low)} <span className="text-lg font-normal text-muted-foreground">to</span> {money(view.pricing.high)}</p>}
                {!firstDesign && <p className="text-xs text-muted-foreground">A new planting plan starts from an example bed. It does not recreate this estimate.</p>}
              </>
            )}
          </div>
        </div>
      )}

      {editor && (
        <div ref={editorRef} tabIndex={-1} className="mt-6 scroll-mt-6 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
          <p className="text-sm text-muted-foreground">{editor.version === original ? (editor.design ? "Starting from the original planting plan." : "Starting from an example bed, with the original estimate as context.") : `Starting from Version ${baseNumber}.`}</p>
          <DesignerConcierge key={editor.build} business={view.business.name} tenantId={view.revisionTenantId} revision={{ initialDesign: editor.design, savedDesign, context: contextualScope, busy: saving || hasPending, onSave: save }} />
        </div>
      )}
      {notice && <p className="mt-4 rounded-lg border bg-muted/40 p-3 text-sm" role="status">{notice}</p>}
      {failure && <p className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">{failure}</p>}
    </section>
  );
}
