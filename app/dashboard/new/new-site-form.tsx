"use client";

import { useActionState, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { ArrowRight, BookOpen, Check, ClipboardList, Construction, Loader2, MapPin, Palette, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { createSite } from "@/lib/actions";
import { ACCENTS } from "@/lib/content";
import { FormMessage } from "@/components/forms";
import { DraftStatus } from "@/components/ai-elements/draft-status";

const EXAMPLES = [
  {
    label: "Roofing",
    displayName: "Pecan Hollow Roofing",
    icon: Construction,
    data: {
      businessName: "Pecan Hollow Roofing (demo)",
      trade: "Roofing",
      serviceArea: "Weatherford, Aledo and Parker County, TX",
      services: "Roof replacement, storm and hail damage repair, gutter installation, roof inspections",
      difference: "Family crew, not subcontractors. We photograph every part of the roof so you see what we see. Cleanup with a magnet sweep for nails.",
      phone: "(817) 555-0175",
      hours: "Mon–Sat, 7am–7pm",
      accent: "slate",
    },
  },
  {
    label: "Electrical",
    displayName: "Trinity Spark Electric",
    icon: Zap,
    data: {
      businessName: "Trinity Spark Electric (demo)",
      trade: "Electrician",
      serviceArea: "Arlington, Grand Prairie and Mansfield, TX",
      services: "Panel upgrades, EV charger installs, ceiling fans and lighting, troubleshooting outages",
      difference: "Same-week appointment options. A clear explanation before work starts. We'll walk through the panel and write down what we find.",
      phone: "(682) 555-0133",
      hours: "Mon–Fri, 8am–6pm",
      accent: "clay",
    },
  },
];

function Submit() {
  const { pending } = useFormStatus();
  return (
    <div className="rounded-2xl border border-[#d7e4db] bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#eaf3ed] text-[#2c664e]"><ShieldCheck size={19} aria-hidden /></span>
          <p className="text-xs leading-relaxed text-[#43574b]"><strong className="block text-sm font-semibold text-[#1b3428]">Draft first. Publish yourself.</strong>Nothing from this form goes live automatically.</p>
        </div>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#183e2e] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#285840] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#285840] disabled:cursor-wait disabled:opacity-65 sm:w-auto"
        >
          {pending ? <><Loader2 className="size-4 motion-safe:animate-spin" aria-hidden /> Drafting your site…</> : <><Sparkles className="size-4" aria-hidden /> Draft my site <ArrowRight className="size-4" aria-hidden /></>}
        </button>
      </div>
      {pending && <DraftStatus />}
    </div>
  );
}

function BriefSection({ index, icon: Icon, title, description, children }: { index: string; icon: typeof MapPin; title: string; description: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#dee6de] bg-white p-4 sm:p-6">
      <div className="mb-4 flex items-center gap-3 border-b border-[#e8ede8] pb-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#eaf3ed] text-[#2d684f]"><Icon size={19} aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold tracking-tight text-[#192f25]">{title}</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-[#4f6256]">{description}</p>
        </div>
        <span className="text-xs font-semibold tracking-wider text-[#526a5b]">{index}</span>
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

const FIELD = "input border-[#dce5dd] bg-[#fbfcfa] text-[#193125] placeholder:text-[#607067] focus:border-[#5c9278] focus:ring-[#e5f1e9]";
const LABEL = "label text-[#244234]";

export function NewSiteForm() {
  const [state, action] = useActionState(createSite, undefined);
  const form = useRef<HTMLFormElement>(null);
  const [example, setExample] = useState<number | null>(null);

  function fillExample(index: number) {
    const f = form.current;
    if (!f) return;
    for (const [k, v] of Object.entries(EXAMPLES[index].data)) {
      const el = f.elements.namedItem(k);
      if (el instanceof RadioNodeList) el.value = v;
      else if (el && "value" in el) (el as HTMLInputElement).value = v;
    }
    setExample(index);
  }

  return (
    <form ref={form} action={action} className="mt-6 space-y-4">
      <section aria-labelledby="sample-title" className="overflow-hidden rounded-2xl border border-[#bdd5c7] bg-[#eaf3ed]">
        <div className="flex items-start gap-3 p-4 sm:p-5">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#1e4836] text-white"><BookOpen size={17} aria-hidden /></span>
          <div className="min-w-0">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[.16em] text-[#365b46]">Sandbox · sample inputs</p>
            <h2 id="sample-title" className="mt-0.5 text-lg font-semibold tracking-tight text-[#163b2a]">Start with a fictional business</h2>
            <p className="mt-1 text-sm leading-relaxed text-[#3e5849]">Load a brief and make it yours, or type fictional details from scratch.</p>
          </div>
        </div>
        <div className="grid gap-2 border-t border-[#c8dece] p-3 sm:grid-cols-2 sm:p-4">
          {EXAMPLES.map((item, i) => (
            <button
              key={item.label}
              type="button"
              aria-label={i === 0 ? "Fill with an example business: Pecan Hollow Roofing" : "Fill with Trinity Spark Electric example"}
              aria-pressed={example === i}
              onClick={() => fillExample(i)}
              className="flex min-w-0 items-center gap-2.5 rounded-xl border border-[#c6d8cc] bg-white p-3 text-left text-[#254535] transition hover:border-[#5c9278] aria-pressed:border-[#5c9278] aria-pressed:bg-[#f7fcf7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#285840]"
            >
              <item.icon size={18} className="shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">
                <strong className="block text-sm">{item.displayName}</strong>
                <span className="block text-xs text-[#526a5b]">{item.label} brief</span>
              </span>
              {example === i ? <Check size={17} className="shrink-0" aria-hidden /> : <ArrowRight size={16} className="shrink-0" aria-hidden />}
            </button>
          ))}
        </div>
        {example !== null && <p className="border-t border-[#c8dece] px-4 py-2 text-xs font-medium text-[#30563f]" role="status">{EXAMPLES[example].displayName} loaded. Review or change the details below.</p>}
      </section>

      <BriefSection index="01 / 03" icon={MapPin} title="Business and market" description="Tell us who you are and where you work.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={LABEL} htmlFor="businessName">Business name</label>
            <input id="businessName" name="businessName" required minLength={2} maxLength={60} className={FIELD} placeholder="Brazos Valley Landscaping" />
          </div>
          <div>
            <label className={LABEL} htmlFor="trade">Trade</label>
            <input id="trade" name="trade" required list="trades" maxLength={40} className={FIELD} placeholder="Landscaping" />
            <datalist id="trades">{["Landscaping", "Plumbing", "Roofing", "HVAC", "Electrician", "Pest control", "House cleaning", "Painting", "Fencing", "Pool service"].map((t) => <option key={t} value={t} />)}</datalist>
          </div>
        </div>
        <div>
          <label className={LABEL} htmlFor="serviceArea">Service area</label>
          <input id="serviceArea" name="serviceArea" required maxLength={80} className={FIELD} placeholder="Granbury, Godley and Hood County, TX" />
        </div>
      </BriefSection>

      <BriefSection index="02 / 03" icon={ClipboardList} title="Services and differentiators" description="Give the draft the details that matter to your customers.">
        <div>
          <label className={LABEL} htmlFor="services">Top services <span className="font-normal text-[#516458]">(comma separated)</span></label>
          <textarea id="services" name="services" required rows={2} maxLength={300} className={`${FIELD} resize-y`} placeholder="Weekly mowing, flower beds, irrigation repair, tree trimming" />
        </div>
        <div>
          <label className={LABEL} htmlFor="difference">What makes you different?</label>
          <textarea id="difference" name="difference" required rows={3} maxLength={300} aria-describedby="difference-hint" className={`${FIELD} resize-y`} placeholder="Same crew every visit. Texts the day before. Owner walks every job." />
          <p id="difference-hint" className="mt-1.5 text-xs text-[#516458]">Use sample facts you can stand behind. The AI is instructed not to invent credentials, prices or guarantees.</p>
        </div>
      </BriefSection>

      <BriefSection index="03 / 03" icon={Palette} title="Contact and brand" description="Set the appearance and fictional contact details.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={LABEL} htmlFor="phone">Phone</label>
            <input id="phone" name="phone" required type="tel" autoComplete="off" className={FIELD} placeholder="(254) 555-0123" />
          </div>
          <div>
            <label className={LABEL} htmlFor="hours">Hours</label>
            <input id="hours" name="hours" maxLength={60} className={FIELD} placeholder="Mon–Sat, 7am–6pm" />
          </div>
          <div className="sm:col-span-2">
            <label className={LABEL} htmlFor="email">Sample owner email <span className="font-normal text-[#516458]">(optional)</span></label>
            <input id="email" name="email" type="email" autoComplete="off" aria-describedby="sample-email-hint" className={FIELD} placeholder="owner@example.com" />
            <p id="sample-email-hint" className="mt-1.5 text-xs text-[#516458]">The sandbox never sends email.</p>
          </div>
        </div>
        <fieldset>
          <legend className={LABEL}>Accent color</legend>
          <div className="flex flex-wrap gap-2">
            {Object.entries(ACCENTS).map(([key, a], i) => (
              <label key={key} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-[#dce5dd] px-3 py-2 text-sm text-[#294437] has-[:checked]:border-[#5c9278] has-[:checked]:bg-[#eaf3ed] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#285840]">
                <input type="radio" name="accent" value={key} defaultChecked={i === 0} className="sr-only" />
                <span className="size-3.5 rounded-full" style={{ background: a.hex }} aria-hidden /> {a.name}
              </label>
            ))}
          </div>
        </fieldset>
      </BriefSection>

      <FormMessage state={state} />
      <Submit />
    </form>
  );
}
