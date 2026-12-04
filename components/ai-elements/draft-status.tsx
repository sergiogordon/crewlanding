import { Sparkles } from "lucide-react";
import styles from "./draft-status.module.css";

/**
 * Status presentation adapted from shadcn/ui AI Elements' official
 * Marker + shimmer composition: https://ui.shadcn.com/docs/utils/shimmer#with-marker
 * The enclosing form provides the actual Server Action state; no simulated progress.
 */
export function DraftStatus() {
  return (
    <div role="status" aria-live="polite" className="mt-4 flex items-start gap-3 rounded-xl border border-[#d6e6d9] bg-[#f0f7f1] p-3.5 text-[#193c2a]">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-md bg-[#e0efe4]"><Sparkles size={16} aria-hidden /></span>
      <div>
        <p className={`${styles.shimmer} text-sm font-semibold`}>Generating your first draft</p>
        <p className="mt-0.5 text-xs leading-relaxed text-[#4b6455]">We’ll show a model result or a labeled template fallback when the request finishes.</p>
      </div>
    </div>
  );
}
