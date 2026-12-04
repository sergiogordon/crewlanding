import { Suspense } from "react";
import { PageSkeleton } from "@/components/skeleton";
import { requireSession, tenantForSession } from "@/lib/auth";
import { SettingsForm } from "./settings-form";
import { LogoUpload } from "./logo-upload";

export default function SettingsPage(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SettingsPageContent {...props} />
    </Suspense>
  );
}

async function SettingsPageContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  const t = (await tenantForSession(id, s))!;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <SettingsForm tenant={t} />
      <LogoUpload tenantId={t.id} current={t.logo_url} blobReady={Boolean(process.env.BLOB_READ_WRITE_TOKEN)} />
    </div>
  );
}
