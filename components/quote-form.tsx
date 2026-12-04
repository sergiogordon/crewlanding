"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, Check, CircleAlert, ClipboardList, Headphones,
  Loader2, LockKeyhole, Send, ShieldCheck,
} from "lucide-react";
import { SAMPLE_QUOTE } from "@/lib/sample-quote";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { quoteProfile, quoteService, quoteTreatment, type QuoteTreatment } from "@/components/quote/quote-content";
import styles from "./quote/quote-form.module.css";

type QuoteProps = {
  tenantId: string;
  businessName: string;
  services: string[];
  button: string;
  treatment?: QuoteTreatment;
};

type SendState = "idle" | "sending" | "sent" | "error";

function errorMessage(status?: number) {
  if (status === 403) return "We couldn’t verify the browser. Refresh the page, then try again.";
  if (status === 404) return "This demo is not accepting requests yet. Try again after the site is published.";
  if (status === 429) return "This demo has received too many requests. Give it a minute and try again.";
  return "The demo couldn’t confirm your request. Check your connection and try again.";
}

function QuoteProgress({ step }: { step: 1 | 2 }) {
  return (
    <ol className={styles.progress} aria-label="Quote progress">
      <li aria-current={step === 1 ? "step" : undefined} data-status={step === 1 ? "active" : "complete"}>
        <span className={styles.stepNumber} aria-hidden="true">{step === 1 ? "1" : <Check size={13} />}</span>
        <span>Choose service</span>
      </li>
      <li aria-current={step === 2 ? "step" : undefined} data-status={step === 2 ? "active" : "upcoming"}>
        <span className={styles.stepNumber} aria-hidden="true">2</span>
        <span>Review request</span>
      </li>
    </ol>
  );
}

export function QuoteForm({ tenantId, businessName, services, treatment: suggested }: QuoteProps) {
  const treatment = quoteTreatment(businessName, suggested);
  const profile = quoteProfile(treatment);
  const serviceOptions = [...new Set(services.filter((service) => service.trim().length > 0))];
  const [step, setStep] = useState<1 | 2>(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [state, setState] = useState<SendState>("idle");
  const [error, setError] = useState("");
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const inFlight = useRef(false);
  const moveFocus = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const isSending = state === "sending";
  const choice = quoteService(treatment, selected ?? "");
  const displayName = businessName.replace(/\s*\(demo\)\s*$/i, "").trim();

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    heading.current?.focus({ preventScroll: true });
  }, [step, state]);

  useEffect(() => {
    function selectLinkedService(event: MouseEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.button !== 0 || inFlight.current) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[data-quote-service]") : null;
      if (!link || link.getAttribute("href") !== "#quote") return;
      const service = link.dataset.quoteService;
      if (service === undefined || !services.includes(service)) return;
      setSelected(service);
      setStep(1);
      setState("idle");
      setError("");
    }
    document.addEventListener("click", selectLinkedService);
    return () => document.removeEventListener("click", selectLinkedService);
  }, [services]);

  function changeStep(next: 1 | 2) {
    moveFocus.current = true;
    setError("");
    setState("idle");
    setStep(next);
  }

  function reset() {
    setSelected(null);
    setReceiptId(null);
    changeStep(1);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || selected === null) return;
    if (step === 1) return changeStep(2);
    const formData = new FormData(event.currentTarget);
    inFlight.current = true;
    setError("");
    setState("sending");
    try {
      // Keep this normal browser fetch so Vercel BotID attaches its proof.
      // No contact data is sent; the API applies the approved synthetic fixture.
      const response = await fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          service: selected,
          company: String(formData.get("company") ?? ""),
        }),
      });
      if (!response.ok) {
        setError(errorMessage(response.status));
        setState("error");
        return;
      }
      const payload = await response.json() as { ok?: boolean; id?: unknown };
      if (payload.ok !== true) throw new Error("Quote was not acknowledged");
      setReceiptId(typeof payload.id === "string" && /^q_[a-zA-Z0-9]+$/.test(payload.id) ? payload.id : null);
      moveFocus.current = true;
      setState("sent");
    } catch {
      setError(errorMessage());
      setState("error");
    } finally {
      inFlight.current = false;
    }
  }

  if (state === "sent") {
    return (
      <Card className={styles.shell} data-treatment={treatment}>
        <CardContent className={styles.success}>
          <span className={styles.successIcon}><Check size={29} aria-hidden="true" /></span>
          <p className={styles.eyebrow}>SAMPLE REQUEST · RECEIVED</p>
          <h3 ref={heading} tabIndex={-1} className={styles.title}>Sample quote sent.</h3>
          <p className={styles.body}>The demo received your request for {displayName}. No one will call, text, or email you.</p>
          {receiptId && <div className={styles.confirmation}><ClipboardList size={16} aria-hidden="true" /><span>Request ID</span><code>{receiptId}</code></div>}
          <button type="button" className={styles.textAction} onClick={reset}>Start a new request <ArrowRight size={16} aria-hidden="true" /></button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={styles.shell} data-treatment={treatment}>
      <CardHeader className={styles.header}>
        <div className={styles.topline}>
          <span className={styles.identity}><profile.Icon size={15} aria-hidden="true" /> <span>{profile.kicker}</span></span>
          <span className={styles.demoLabel}><span aria-hidden="true" /> DEMO ONLY</span>
        </div>
        <QuoteProgress step={step} />
      </CardHeader>
      <form onSubmit={handleSubmit} aria-busy={isSending}>
        <CardContent className={styles.content}>
          <h3 ref={heading} tabIndex={-1} className={styles.title}>
            {step === 1 ? profile.title : "Review your request."}
          </h3>
          <p className={styles.body}>
            {step === 1 ? profile.intro : "Here’s exactly what the demo will receive. It doesn’t collect your contact details."}
          </p>
          {step === 1 ? (
            <fieldset className={styles.options}>
              <legend className={styles.srOnly}>Choose a sample service</legend>
              {[...serviceOptions, ""].map((service) => {
                const option = quoteService(treatment, service);
                return (
                  <label key={service} className={styles.option} data-selected={selected === service}>
                    <input className={styles.srOnly} type="radio" name={`${id}-service`} value={service} checked={selected === service} onChange={() => setSelected(service)} />
                    <span className={styles.optionIcon}><option.Icon size={18} aria-hidden="true" /></span>
                    <span className={styles.optionCopy}>
                      <span>{option.label}</span>
                      {option.description && <small>{option.description}</small>}
                    </span>
                    <span className={styles.radioIcon} aria-hidden="true"><Check size={12} strokeWidth={3} /></span>
                  </label>
                );
              })}
            </fieldset>
          ) : (
            <div className={styles.review} aria-label="Sample request details">
              <div className={styles.reviewRow}>
                <span className={styles.optionIcon}><choice.Icon size={17} aria-hidden="true" /></span>
                <div><span>Service</span><strong>{choice.label}</strong></div>
              </div>
              <div className={styles.reviewRow}>
                <span className={styles.optionIcon}><Headphones size={17} aria-hidden="true" /></span>
                <div><span>Sample contact</span><strong>{SAMPLE_QUOTE.name} <span className={styles.dot}>·</span> {SAMPLE_QUOTE.phone}</strong></div>
              </div>
              <div className={styles.reviewRow}>
                <span className={styles.optionIcon}><LockKeyhole size={17} aria-hidden="true" /></span>
                <div><span>Privacy</span><strong>No real personal details or callbacks.</strong></div>
              </div>
            </div>
          )}
          {/* Kept in both steps; empty for ordinary users. */}
          <div aria-hidden="true" className={styles.srOnly}>
            <label htmlFor={`${id}-company`}>Company</label>
            <input id={`${id}-company`} name="company" tabIndex={-1} autoComplete="off" />
          </div>
          {error && <p className={styles.error} role="alert"><CircleAlert size={17} aria-hidden="true" />{error}</p>}
        </CardContent>
        <CardFooter className={styles.actions}>
          {step === 2 && (
            <button type="button" className={styles.back} onClick={() => changeStep(1)} disabled={isSending}>
              <ArrowLeft size={16} aria-hidden="true" /> Back
            </button>
          )}
          <button type="submit" className={styles.primary} disabled={isSending || selected === null}>
            {isSending ? "Sending sample request…" : step === 1 ? "Continue" : "Send sample request"}
            {isSending ? <Loader2 className={styles.spinner} size={17} aria-hidden="true" /> : step === 1 ? <ArrowRight size={17} aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}
          </button>
          <p className={styles.privacy}><ShieldCheck size={13} aria-hidden="true" /> Sample information only. No real service is requested.</p>
        </CardFooter>
      </form>
    </Card>
  );
}
