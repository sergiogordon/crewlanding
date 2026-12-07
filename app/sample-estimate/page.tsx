import { ArrowLeft, ArrowRight } from "lucide-react";
import { DEFAULT_DESIGN, money, priceDesign } from "@/lib/concierge/design";

export const metadata = { title: "Sample landscape estimate | CrewLanding", description: "See an itemized example for a 240-square-foot planting bed before requesting an estimate for your own yard." };

export default function SampleEstimate() {
  const estimate = priceDesign(DEFAULT_DESIGN);
  return <main className="fieldbook min-h-dvh">
    <article className="mx-auto max-w-3xl px-5 py-10 sm:px-10">
      <a className="field-link" href="/"><ArrowLeft size={16} aria-hidden /> Back to CrewLanding</a>
      <header className="mt-12 mb-8">
        <p className="field-label">Brazos Valley Landscaping / Sample estimate</p>
        <h1 className="mt-3 font-serif text-4xl sm:text-5xl">Front bed refresh</h1>
        <p className="field-text mt-4">A 240-square-foot planting bed with hardwood mulch, a hedge border and limestone edging. These figures illustrate the work, not a quote for your property.</p>
      </header>
      <section aria-label="Before and after yard comparison" className="mb-8 grid gap-5 sm:grid-cols-2 sm:gap-3">
        {[
          { stage: "Before", detail: "Existing yard", file: "hero-before", alt: "Original view of the sample front yard before landscaping" },
          { stage: "After", detail: "Illustrative concept", file: "hero-after", alt: "The same yard with the proposed planting bed and finished edging" },
        ].map(({ stage, detail, file, alt }) => (
          <figure key={stage}>
            <img src={`/samples/${file}.jpg`} alt={alt} width={1200} height={900} className="aspect-[4/3] w-full rounded-xl object-cover" />
            <figcaption className="mt-2 flex flex-wrap items-baseline gap-x-2"><strong className="field-label">{stage}</strong><span className="text-sm">{detail}</span></figcaption>
          </figure>
        ))}
      </section>
      <section aria-labelledby="range" className="field-wash rounded-xl p-6">
        <h2 id="range" className="field-label">Estimated project range</h2>
        <p className="mt-2 font-serif text-3xl">{money(estimate.low)} – {money(estimate.high)}</p>
        <p className="field-note">Includes materials and labor. The crew would confirm measurements and site conditions before quoting the job.</p>
      </section>
      <table className="my-8 w-full text-left">
        <caption className="pb-3 text-left font-serif text-2xl">What’s included</caption>
        <thead><tr className="border-b"><th scope="col" className="py-2">Work item</th><th scope="col" className="text-right">Amount</th></tr></thead>
        <tbody>{estimate.lines.map(line => <tr className="border-b" key={line.sku}><td className="py-3">{line.name}<span className="block text-sm">{line.qty} × {line.unit}</span></td><td className="text-right tabular-nums">{money(line.total)}</td></tr>)}</tbody>
      </table>
      <a className="field-button" href="/s/brazos-valley#quote">Get an estimate for my yard <ArrowRight aria-hidden size={17} /></a>
    </article>
  </main>;
}
