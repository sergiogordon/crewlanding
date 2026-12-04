import { Suspense } from "react";
import { PageSkeleton } from "@/components/skeleton";
import { requireSession, tenantForSession } from "@/lib/auth";
import { SettingsForm } from "./settings-form";
import { LogoUpload } from "./logo-upload";

export default function SettingsPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SettingsPageContent {...props} />
    </Suspense>
  );
}

async function SettingsPageContent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const s = await requireSession();
  const t = (await tenantForSession(id, s))!;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        {sp.saved === "1" && (
          <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            Saved. The live site shows the change now; other businesses are untouched.
          </p>
        )}
        <SettingsForm tenant={t} />
      </div>
      <LogoUpload tenantId={t.id} current={t.logo_url} blobReady={Boolean(process.env.BLOB_READ_WRITE_TOKEN)} />
    </div>
  );
}
