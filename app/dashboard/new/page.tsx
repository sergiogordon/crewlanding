import { NewSiteForm } from "./new-site-form";

export const metadata = { title: "New site · LocalSiteKit" };

export default function NewSitePage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold tracking-tight">New business site</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Five questions. AI drafts the copy from your answers only; phone, hours and service area come straight from what you type. You review before it goes live.
      </p>
      <NewSiteForm />
    </div>
  );
}
