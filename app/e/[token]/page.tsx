import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { Plus } from "lucide-react";
import { EstimateLive } from "@/components/estimate/estimate-live";
import { SiteMark } from "@/components/site/mark";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { estimateViewFor } from "@/lib/estimate/store";
import { logEventOnce } from "@/lib/leads";
import type { Treatment } from "@/lib/trades";

export const metadata: Metadata = { title: "Your estimate", robots: { index: false } };

type Props = { params: Promise<{ token: string }> };

/**
 * The customer's estimate. Opens the moment they submit the form, shows the
 * durable workflow's progress live, then becomes the estimate itself. The same
 * link is what the email carries. The token in the URL is the only credential.
 */
export default function EstimatePage({ params }: Props) {
  // Slide 3 · Step 4: Show a placeholder while the server loads the initial estimate view.
  return (
    <Suspense fallback={<div aria-busy="true" role="status" className="mx-auto max-w-2xl space-y-4 px-6 pt-24"><span className="sr-only">Loading estimate</span><Skeleton className="h-12 w-3/4" /><Skeleton className="h-64" /></div>}>
      <Estimate params={params} />
    </Suspense>
  );
}

async function Estimate({ params }: Props) {
  await connection();
  const { token } = await params;
  if (!/^[a-z0-9]{20,40}$/.test(token)) notFound();
  // Slide 3 · Step 4: Look up the initial estimate view using the browser token.
  const view = await estimateViewFor({ token });
  if (!view) notFound();
  if (view.stage === "sent") await logEventOnce(view.quoteId, "estimate_viewed");
  const treatment = view.business.treatment as Treatment;
  const storefront = view.business.storefrontUrl;
  const brandClass = "flex min-w-0 items-center gap-2 font-display text-sm leading-tight font-semibold tracking-tight sm:gap-2.5 sm:text-lg";
  const brand = (
    <>
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground sm:size-9"><SiteMark treatment={treatment} className="size-[18px]" /></span>
      <span className="min-w-0">{view.business.name}</span>
    </>
  );
  return (
    <div data-theme={treatment} className="min-h-dvh bg-background text-foreground">
      <header className="border-b bg-card/70 backdrop-blur">
        <div className="mx-auto flex min-h-16 max-w-5xl items-center justify-between gap-3 px-4 py-2 sm:gap-4 sm:px-6">
          {storefront ? (
            <a href={storefront} referrerPolicy="no-referrer" className={`${brandClass} rounded-md hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring`}>{brand}</a>
          ) : <span className={brandClass}>{brand}</span>}
          <span className="hidden min-w-0 truncate text-right text-sm text-muted-foreground lg:block">{view.customer.service ?? "Estimate"} · requested {new Date(view.createdAt).toLocaleString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit", month: "short", day: "numeric" })} CT</span>
          {storefront && (
            <Button asChild variant="outline" size="sm" className="min-h-11">
              <a href={`${storefront}#quote`} referrerPolicy="no-referrer"><Plus className="hidden sm:block" aria-hidden /> Start new estimate</a>
            </Button>
          )}
        </div>
      </header>
      <main id="content"><EstimateLive initial={view} /></main>
    </div>
  );
}
