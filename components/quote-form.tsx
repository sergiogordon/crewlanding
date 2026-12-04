"use client";

import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { SAMPLE_QUOTE } from "@/lib/sample-quote";

export function QuoteForm({
  tenantId,
  businessName,
  services,
  button,
}: {
  tenantId: string;
  businessName: string;
  services: string[];
  button: string;
}) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setState("sending");
    setError("");
    try {
      // fetch (not a native form post) so BotID can attach its proof.
      const res = await fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId, ...Object.fromEntries(fd.entries()) }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Something went wrong. Please call us instead.");
      setState("sent");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setState("error");
    }
  }

  if (state === "sent") {
    return (
      <div className="flex flex-col items-center py-8 text-center" role="status">
        <CheckCircle2 className="size-10" style={{ color: "var(--accent)" }} aria-hidden />
        <h3 className="mt-3 text-lg font-semibold">Sample quote sent</h3>
        <p className="mt-1 max-w-xs text-sm text-muted">
          Your sample quote for {businessName.replace(/\s*\(demo\)\s*/i, "")} is in the demo. No one will call you.
        </p>
        <button className="btn-ghost mt-5" onClick={() => setState("idle")}>Send another</button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3" noValidate={false}>
      <div className="rounded-lg bg-panel p-3 text-sm text-muted">
        <span className="font-medium text-ink">{SAMPLE_QUOTE.name}</span> · {SAMPLE_QUOTE.phone}
        <p className="mt-1">{SAMPLE_QUOTE.message}</p>
      </div>
      <div>
        <label className="label" htmlFor="q-service">What do you need?</label>
        <select id="q-service" name="service" className="input" defaultValue="">
          <option value="">Not sure yet</option>
          {services.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>
      {/* Honeypot: real people never see or fill this. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="q-company">Company</label>
        <input id="q-company" name="company" tabIndex={-1} autoComplete="off" />
      </div>
      {state === "error" && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      <button type="submit" disabled={state === "sending"} className="btn-accent w-full py-3 text-[15px]">
        {state === "sending" ? <><Loader2 className="size-4 animate-spin" aria-hidden /> Sending…</> : button}
      </button>
      <p className="text-center text-xs text-muted">The demo submits only the sample contact above. No callback will be made.</p>
    </form>
  );
}
