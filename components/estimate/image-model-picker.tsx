"use client";

import { useId } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { DEFAULT_IMAGE_MODEL, IMAGE_MODELS, isImageModel, type ImageModel } from "@/lib/rendering/image-models";

export function ImageModelPicker({ value, onChange, disabled }: {
  value: ImageModel | undefined;
  onChange: (value: ImageModel) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const selected = value ?? DEFAULT_IMAGE_MODEL;
  return (
    <details className="group rounded-lg border bg-secondary/30">
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <SlidersHorizontal className="size-4" aria-hidden />
        Advanced settings
        <ChevronDown className="ml-auto size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
      </summary>
      <div className="space-y-2 border-t px-3 py-3">
        <label htmlFor={id} className="block text-sm font-medium">Image model</label>
        <select id={id} aria-describedby={`${id}-help`} value={selected} disabled={disabled}
          onChange={(event) => { if (isImageModel(event.target.value)) onChange(event.target.value); }}
          className="min-h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60">
          {IMAGE_MODELS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
        <p id={`${id}-help`} className="text-xs leading-relaxed text-muted-foreground">
          {IMAGE_MODELS.find((model) => model.id === selected)?.description} Changes the rendering only, not the estimate.
        </p>
      </div>
    </details>
  );
}
