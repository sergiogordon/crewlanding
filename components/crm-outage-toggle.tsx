"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { setCrmOutage } from "@/lib/actions";

export function CrmOutageToggle({ on }: { on: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      {msg && <span className="text-xs text-muted">{msg}</span>}
      <button
        className="btn-ghost px-2.5 py-1.5 text-xs"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await setCrmOutage(!on);
            setMsg(r?.error ?? null);
          })
        }
      >
        {pending && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
        {on ? "End outage" : "Simulate outage"}
      </button>
    </span>
  );
}
