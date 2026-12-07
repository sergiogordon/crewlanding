import Image from "next/image";
import { ArrowUpRight } from "lucide-react";
import { LANDSCAPE_IDEAS } from "@/lib/landscape-ideas";
import { DesignerConcierge } from "@/components/concierge/designer-concierge";
import { ScrollToHash } from "./scroll-to-hash";

export function LandscapeStudio({ business = "Brazos Valley Landscaping", tenantId, samples }: { business?: string; tenantId?: string; samples?: readonly { key: string; src: string; label: string }[] }) {
  return (
    <section id="design-studio" aria-labelledby="studio-heading" className="scroll-mt-20 border-y bg-secondary/45">
      <ScrollToHash id="design-studio" />
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="grid items-end gap-x-12 gap-y-6 lg:grid-cols-[1.32fr_1fr]">
          <div>
            <p className="flex items-center gap-2 font-mono text-[11px] font-semibold tracking-[.16em] text-brand uppercase"><span className="size-1.5 rounded-full bg-brand" aria-hidden /> Brazos Valley design studio</p>
            <h2 id="studio-heading" className="mt-4 font-display text-[2.4rem] leading-[1.02] font-medium tracking-[-0.02em] sm:text-6xl"><span className="block">Design it.</span><span className="block">See it drawn.</span><span className="block">Know the price.</span></h2>
          </div>
          <div>
            <p className="max-w-md text-[15px] leading-relaxed text-muted-foreground">Start from a direction that feels like your yard, then shape it with the concierge. Your choices go with the brief, so the designer already knows what caught your eye.</p>
            <ol className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[13px] font-medium">
              {["Pick a direction", "Shape the plan", "Get the quote"].map((step, i) => (
                <li key={step} className="flex items-center gap-2">
                  <span className="grid size-6 place-items-center rounded-full border border-foreground/70 font-mono text-[10px] font-semibold">{String(i + 1).padStart(2, "0")}</span>
                  {step}
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* Directions: reference boards, numbered like the keynotes on the plan below. */}
        <div className="mt-10 grid gap-5 md:grid-cols-2">
          {LANDSCAPE_IDEAS.map((idea, i) => (
            <article key={idea.id} className="group relative isolate flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-[22px] bg-[#13221a] text-[#f3eedd] shadow-[0_30px_60px_-34px_rgb(19_34_26/.7)] min-[480px]:aspect-[5/4] md:aspect-[4/3]">
              <Image src={idea.image} alt={idea.alt} fill sizes="(min-width: 768px) 560px, 92vw" className="-z-20 object-cover motion-safe:transition-transform motion-safe:duration-700 motion-safe:group-hover:scale-[1.03]" />
              <div className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgb(19_34_26/.94)_0%,rgb(19_34_26/.62)_38%,transparent_70%)]" aria-hidden />
              <p className="absolute top-5 left-5 flex items-center gap-2.5 sm:top-6 sm:left-6">
                <span className="grid size-8 place-items-center rounded-full border border-[#24352a] bg-[#faf6ea] font-mono text-[11px] font-semibold text-[#24352a]">{String(i + 1).padStart(2, "0")}</span>
                <span className="rounded-full bg-[#13221a]/70 px-2.5 py-1 font-mono text-[10px] font-semibold tracking-[.16em] uppercase backdrop-blur">Direction</span>
              </p>
              <div className="p-5 sm:p-7">
                <h3 className="font-display text-[1.75rem] leading-[1.05] font-medium tracking-[-0.015em] sm:text-4xl">{idea.title}</h3>
                <p className="mt-2.5 max-w-md text-sm leading-relaxed text-[#f3eedd]/80 sm:text-[15px]">{idea.description}</p>
                <a href="#quote" data-quote-idea={idea.id} aria-label={`Talk to a designer about ${idea.title.toLowerCase()}`} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#f3eedd] px-4 text-sm font-medium text-[#13221a] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c5dc86]">
                  Talk to a designer <ArrowUpRight size={16} aria-hidden />
                </a>
              </div>
            </article>
          ))}
        </div>
        <DesignerConcierge business={business} tenantId={tenantId} samples={samples} />
        <p className="mt-5 text-sm text-muted-foreground">Illustrative references, not finished work or plans for your property. Sending a brief opens your estimate, priced from the details you give us; it doesn't book a consultation.</p>
      </div>
    </section>
  );
}
