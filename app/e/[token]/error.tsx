"use client";

import { useEffect } from "react";

/**
 * Error boundary for the customer's estimate page. A failed lookup or render here must not
 * look like the quote was lost: it was saved before this page opened, and the link still works.
 */
export default function EstimateError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => { console.error("estimate page error", error.digest ?? error.message); }, [error]);
  return (
    <main id="content" className="mx-auto w-full max-w-lg px-6 py-24" role="alert">
      <p className="font-mono text-[11px] font-semibold tracking-[.16em] text-muted-foreground uppercase">Estimate</p>
      <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight">We couldn&apos;t load your estimate just now.</h1>
      <p className="mt-4 leading-relaxed text-muted-foreground">
        Your request was saved. This is a temporary problem showing the page, so there&apos;s no need to submit again. Try again in a moment; this same link will keep working.
      </p>
      <button type="button" className="btn-primary mt-6 min-h-11" onClick={() => retry()}>Try again</button>
    </main>
  );
}
