"use client";

import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";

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
  const [name, setName] = useState("");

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
      setName(String(fd.get("name") || "").split(" ")[0]);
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
        <h3 className="mt-3 text-lg font-semibold">Thanks{name ? `, ${name}` : ""}!</h3>
        <p className="mt-1 max-w-xs text-sm text-muted">
          {businessName.replace(/\s*\(demo\)\s*/i, "")} has your request and will call you back soon.
        </p>
        <button className="btn-ghost mt-5" onClick={() => setState("idle")}>Send another</button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3" noValidate={false}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="q-name">Name</label>
          <input id="q-name" name="name" required maxLength={80} autoComplete="name" className="input" placeholder="Jordan Smith" />
        </div>
        <div>
          <label className="label" htmlFor="q-phone">Phone</label>
          <input id="q-phone" name="phone" required type="tel" maxLength={24} autoComplete="tel" className="input" placeholder="(555) 555-0142" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="q-email">Email <span className="font-normal text-muted">(optional)</span></label>
        <input id="q-email" name="email" type="email" maxLength={120} autoComplete="email" className="input" placeholder="you@example.com" />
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
      <div>
        <label className="label" htmlFor="q-message">Details <span className="font-normal text-muted">(optional)</span></label>
        <textarea id="q-message" name="message" rows={3} maxLength={1000} className="input resize-none" placeholder="Tell us about the job, the property and timing." />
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
      <p className="text-center text-xs text-muted">No spam. We only use this to reply about your quote.</p>
    </form>
  );
}
