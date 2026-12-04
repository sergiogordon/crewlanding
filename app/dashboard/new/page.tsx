import { NewSiteForm } from "./new-site-form";

export const metadata = { title: "New site · LocalSiteKit" };

export default function NewSitePage() {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">New business site</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        Five questions. The copy is written from your answers while you watch, in the look that fits the trade. You review and publish it yourself.
      </p>
      <NewSiteForm />
    </div>
  );
}
