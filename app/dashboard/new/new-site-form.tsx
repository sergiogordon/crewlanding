"use client";

import { useActionState, useRef } from "react";
import { useFormStatus } from "react-dom";
import { Loader2, Sparkles, Wand2 } from "lucide-react";
import { createSite } from "@/lib/actions";
import { ACCENTS } from "@/lib/content";
import { FormMessage } from "@/components/forms";

const EXAMPLES = [
  {
    businessName: "Pecan Hollow Roofing (demo)",
    trade: "Roofing",
    serviceArea: "Weatherford, Aledo and Parker County, TX",
    services: "Roof replacement, storm and hail damage repair, gutter installation, roof inspections",
    difference: "Family crew, not subcontractors. We photograph every part of the roof so you see what we see. Cleanup with a magnet sweep for nails.",
    phone: "(817) 555-0175",
    hours: "Mon–Sat, 7am–7pm",
    accent: "slate",
  },
  {
    businessName: "Trinity Spark Electric (demo)",
    trade: "Electrician",
    serviceArea: "Arlington, Grand Prairie and Mansfield, TX",
    services: "Panel upgrades, EV charger installs, ceiling fans and lighting, troubleshooting outages",
    difference: "Same-week appointments. Upfront flat-rate pricing explained before we start. Licensed master electrician on every job.",
    phone: "(682) 555-0133",
    hours: "Mon–Fri, 8am–6pm",
    accent: "clay",
  },
];

function Submit() {
  const { pending } = useFormStatus();
  return (
    <>
      <button type="submit" disabled={pending} className="btn-primary w-full py-3 sm:w-auto">
        {pending ? <><Loader2 className="size-4 animate-spin" aria-hidden /> Drafting your site…</> : <><Sparkles className="size-4" aria-hidden /> Draft my site</>}
      </button>
      {pending && <p className="text-sm text-muted" role="status">AI is writing headline, services, about and FAQ from your answers. Usually 5 to 20 seconds; if the model is slow, a template draft fills in instead.</p>}
    </>
  );
}

export function NewSiteForm() {
  const [state, action] = useActionState(createSite, undefined);
  const form = useRef<HTMLFormElement>(null);

  function fillExample() {
    const ex = EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)];
    const f = form.current;
    if (!f) return;
    for (const [k, v] of Object.entries(ex)) {
      const el = f.elements.namedItem(k);
      if (el instanceof RadioNodeList) el.value = v;
      else if (el && "value" in el) (el as HTMLInputElement).value = v;
    }
  }

  return (
    <form ref={form} action={action} className="mt-6 space-y-6">
      <div className="flex justify-end">
        <button type="button" onClick={fillExample} className="btn-ghost py-1.5 text-xs"><Wand2 className="size-3.5" aria-hidden /> Fill with an example business</button>
      </div>
      <section className="card space-y-4 p-5 sm:p-6">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">1 · The business</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="businessName">Business name</label>
            <input id="businessName" name="businessName" required minLength={2} maxLength={60} className="input" placeholder="Brazos Valley Landscaping" />
          </div>
          <div>
            <label className="label" htmlFor="trade">Trade</label>
            <input id="trade" name="trade" required list="trades" maxLength={40} className="input" placeholder="Landscaping" />
            <datalist id="trades">{["Landscaping", "Plumbing", "Roofing", "HVAC", "Electrician", "Pest control", "House cleaning", "Painting", "Fencing", "Pool service"].map((t) => <option key={t} value={t} />)}</datalist>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="serviceArea">2 · Service area</label>
          <input id="serviceArea" name="serviceArea" required maxLength={80} className="input" placeholder="Granbury, Godley and Hood County, TX" />
        </div>
      </section>

      <section className="card space-y-4 p-5 sm:p-6">
        <div>
          <label className="label" htmlFor="services">3 · Top services <span className="font-normal text-muted">(comma separated)</span></label>
          <textarea id="services" name="services" required rows={2} maxLength={300} className="input resize-none" placeholder="Weekly mowing, flower beds, irrigation repair, tree trimming" />
        </div>
        <div>
          <label className="label" htmlFor="difference">4 · What makes you different?</label>
          <textarea id="difference" name="difference" required rows={3} maxLength={300} className="input resize-none" placeholder="Same crew every visit. Texts the day before. Owner walks every job." />
          <p className="mt-1.5 text-xs text-muted">Only what's true. The AI is told never to invent licenses, years in business, prices or guarantees.</p>
        </div>
      </section>

      <section className="card space-y-4 p-5 sm:p-6">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">5 · Contact and look</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="phone">Phone</label>
            <input id="phone" name="phone" required type="tel" className="input" placeholder="(254) 555-0123" />
          </div>
          <div>
            <label className="label" htmlFor="hours">Hours</label>
            <input id="hours" name="hours" maxLength={60} className="input" placeholder="Mon–Sat, 7am–6pm" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="email">Owner email for new leads <span className="font-normal text-muted">(optional)</span></label>
            <input id="email" name="email" type="email" className="input" placeholder="owner@example.com" />
          </div>
        </div>
        <fieldset>
          <legend className="label">Accent color</legend>
          <div className="flex flex-wrap gap-2">
            {Object.entries(ACCENTS).map(([key, a], i) => (
              <label key={key} className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm has-[:checked]:border-ink has-[:checked]:ring-2 has-[:checked]:ring-black/5">
                <input type="radio" name="accent" value={key} defaultChecked={i === 0} className="sr-only" />
                <span className="size-4 rounded-full" style={{ background: a.hex }} aria-hidden /> {a.name}
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      <FormMessage state={state} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Submit />
      </div>
    </form>
  );
}
