"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Download, Loader2, Pencil } from "lucide-react";
import { Compare } from "@/components/estimate/compare";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MAX_CONCEPT_EDIT_LENGTH } from "@/lib/estimate/concepts";
import type { EveConcept } from "@/lib/estimate/eve-concept";

/** Vercel Blob and the local media route both serve attachments when download=1. */
export function eveDownloadUrl(src: string): string {
  if (src.startsWith("/api/media/")) return `${src}?download=1`;
  const url = new URL(src);
  url.searchParams.set("download", "1");
  return url.href;
}

export function EveConceptCard({ initial, revisions, onRevision, onChangeDesign }: {
  initial: EveConcept;
  revisions: readonly EveConcept[];
  onRevision: (concept: EveConcept) => void;
  onChangeDesign?: () => void;
}) {
  const versions = [initial, ...revisions];
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [instructions, setInstructions] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();
  const index = selected ?? versions.length - 1;
  const concept = versions[index];

  useEffect(() => {
    if (editing) field.current?.focus();
  }, [editing]);

  async function editImage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !concept.editToken || instructions.trim().length < 5) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/eve/concept", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ editToken: concept.editToken, instructions }),
        signal: AbortSignal.timeout(155_000),
      });
      const result = await response.json().catch(() => ({})) as { concept?: EveConcept; error?: string };
      if (!response.ok || !result.concept?.url) throw new Error(result.error ?? "The image couldn't be edited. Try again.");
      const previous = versions.findIndex((version) => version.url === result.concept?.url);
      onRevision(result.concept);
      setSelected(previous >= 0 ? previous : null);
      setEditing(false);
      setInstructions("");
    } catch (err) {
      setError(err instanceof Error && err.name !== "TimeoutError" ? err.message : "The edit took too long. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <article className="overflow-hidden rounded-xl border bg-card" aria-label="Yard concept">
      <Compare key={concept.url} before={concept.beforeUrl} after={concept.url} alt="Your yard with the proposed design"
        beforeLabel="Your photo" afterLabel={index === 0 ? "Eve's concept" : "Revised concept"} />
      <div className="space-y-2 px-3 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="outline"><a href={eveDownloadUrl(concept.url)} download><Download aria-hidden /> Download concept</a></Button>
          <Button asChild size="sm" variant="ghost"><a href={eveDownloadUrl(concept.beforeUrl)} download><Download aria-hidden /> Download photo</a></Button>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {concept.editToken && <Button type="button" size="sm" variant="secondary" aria-expanded={editing} disabled={pending}
            onClick={() => { setEditing((value) => !value); setError(null); }}><Pencil aria-hidden /> Edit image</Button>}
          {onChangeDesign && <Button type="button" size="sm" variant="ghost" onClick={onChangeDesign}>Change design and price</Button>}
          {versions.length > 1 && (
            <select aria-label="Concept version" value={index} disabled={pending} onChange={(event) => {
              setSelected(Number(event.target.value));
              setEditing(false);
              setInstructions("");
              setError(null);
            }} className="h-8 rounded-md border border-input bg-background px-2 text-xs">
              {versions.map((version, i) => <option key={version.url} value={i}>{i === 0 ? "Original concept" : `Revision ${i}`}</option>)}
            </select>
          )}
        </div>
        {editing && (
          <form onSubmit={(event) => void editImage(event)} className="space-y-2 rounded-lg bg-secondary/65 p-3">
            <label htmlFor={fieldId} className="text-sm font-medium">What should change in this image?</label>
            <Textarea ref={field} id={fieldId} value={instructions} onChange={(event) => setInstructions(event.target.value)}
              disabled={pending} maxLength={MAX_CONCEPT_EDIT_LENGTH} rows={2} placeholder="Add a low stone border along the bed" />
            <p className="text-xs text-muted-foreground">Image edits are illustrative. Use Change design and price for a new estimate.</p>
            <Button type="submit" size="sm" variant="brand" disabled={pending || instructions.trim().length < 5}>
              {pending && <Loader2 className="animate-spin" aria-hidden />}{pending ? "Revising image…" : "Create revision"}
            </Button>
            {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          </form>
        )}
        <p className="text-[11px] text-muted-foreground">The crew confirms what fits on site.</p>
      </div>
    </article>
  );
}
