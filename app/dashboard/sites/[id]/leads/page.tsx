import { Suspense } from "react";
import { connection } from "next/server";
import { PageSkeleton } from "@/components/skeleton";
import { LeadsLive } from "@/components/dashboard/leads-live";
import { requireSession, tenantForSession } from "@/lib/auth";
import { one } from "@/lib/db";
import { siteUrl } from "@/lib/hosts";
import { leadFeed } from "@/lib/lead-feed";

export default function LeadsPage(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <LeadsPageContent {...props} />
    </Suspense>
  );
}

async function LeadsPageContent({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const s = await requireSession();
  const t = (await tenantForSession(id, s))!;
  const live = await one("select 1 from site_versions where tenant_id = $1 and status = 'published'", [t.id]);
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-muted-foreground">
        Each lead is one durable Vercel Workflow run. Three things happen side by side and none blocks the others: the customer&apos;s estimate, the sync to the agency&apos;s CRM, and the wait for a person to call back. This view updates live.
      </p>
      <LeadsLive tenantId={t.id} initial={await leadFeed(t, s)} siteHref={live ? siteUrl(t.slug) : null} />
    </div>
  );
}
