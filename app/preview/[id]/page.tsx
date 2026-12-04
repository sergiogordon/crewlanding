import { Suspense } from "react";
import { PreviewInner } from "./inner";

export const metadata = { title: "Draft preview", robots: { index: false } };

export default function PreviewPage(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="min-h-dvh animate-pulse bg-panel" />}>
      <PreviewInner {...props} />
    </Suspense>
  );
}
