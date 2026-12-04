"use client";

import { useTransition } from "react";
import { Loader2, PhoneCall } from "lucide-react";
import { markContacted } from "@/lib/actions";

export function ContactedButton({ quoteId }: { quoteId: string }) {
  const [pending, start] = useTransition();
  return (
    <button className="btn-primary shrink-0 py-2" disabled={pending} onClick={() => start(() => markContacted(quoteId))}>
      {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <PhoneCall className="size-4" aria-hidden />} Mark contacted
    </button>
  );
}
