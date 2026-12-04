"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import type { FormState } from "@/lib/actions";

export function SubmitButton({ children, pending: pendingLabel, className = "btn-primary", name, value }: {
  children: React.ReactNode; pending?: string; className?: string; name?: string; value?: string;
}) {
  const { pending, data } = useFormStatus();
  const mine = !name || data?.get(name) === value;
  return (
    <button type="submit" name={name} value={value} disabled={pending} className={className}>
      {pending && mine ? <><Loader2 className="size-4 animate-spin" aria-hidden /> {pendingLabel ?? "Saving…"}</> : children}
    </button>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (state) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [state]);
  if (!state?.error && !state?.ok) return null;
  return (
    <p ref={ref} role={state.error ? "alert" : "status"}
      className={`rounded-lg px-3 py-2 text-sm ${state.error ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`}>
      {state.error ?? state.ok}
    </p>
  );
}

export function ActionForm({ action, children, className }: {
  action: (s: FormState, fd: FormData) => Promise<FormState>;
  children: (state: FormState) => React.ReactNode;
  className?: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return <form action={formAction} className={className}>{children(state)}</form>;
}
