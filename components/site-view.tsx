import { Phone, Clock, MapPin, Check } from "lucide-react";
import { accentOf } from "@/lib/content";
import type { PublishedSite } from "@/lib/site-data";
import { ServiceIcon } from "./icon";
import { QuoteForm } from "./quote-form";

function telHref(phone: string) {
  return `tel:${phone.replace(/[^0-9+]/g, "")}`;
}

/** The single, polished tenant theme. Accent color comes from the business. */
export function SiteView({ site, preview = false }: { site: PublishedSite; preview?: boolean }) {
  const { tenant: t, content: c } = site;
  const a = accentOf(t.accent);
  const isDemo = /\(demo\)/i.test(t.business_name);
  const displayName = t.business_name.replace(/\s*\(demo\)\s*/i, "");
  const style = { "--accent": a.hex, "--accent-soft": a.soft, "--accent-ink": a.ink } as React.CSSProperties;

  return (
    <div className="site min-h-dvh bg-white" style={style}>
      {isDemo && (
        <div className="bg-ink px-4 py-1.5 text-center text-xs text-white/80">
          Demo business with made-up content, built on LocalSiteKit. Quote requests go to the demo dashboard.
        </div>
      )}
      <header className="sticky top-0 z-20 border-b border-line/70 bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5">
          <a href="#top" className="flex min-w-0 items-center gap-2.5">
            {t.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={t.logo_url} alt="" className="size-9 rounded-lg object-cover" />
            ) : (
              <span className="grid size-9 shrink-0 place-items-center rounded-lg text-sm font-bold text-white" style={{ background: "var(--accent)" }}>
                {displayName.split(/\s+/).slice(0, 2).map((w) => w[0]).join("")}
              </span>
            )}
            <span className="truncate font-semibold tracking-tight">{displayName}</span>
          </a>
          <nav className="flex items-center gap-2">
            <a href="#services" className="hidden rounded-lg px-3 py-2 text-sm text-muted hover:text-ink md:block">Services</a>
            <a href="#faq" className="hidden rounded-lg px-3 py-2 text-sm text-muted hover:text-ink md:block">FAQ</a>
            <a href={telHref(t.phone)} className="btn-ghost px-3 py-2">
              <Phone className="size-4" aria-hidden /> <span className="hidden sm:inline">{t.phone}</span><span className="sm:hidden">Call</span>
            </a>
            <a href="#quote" className="btn-accent hidden px-3 py-2 sm:inline-flex">{c.cta.button}</a>
          </nav>
        </div>
      </header>

      <main id="top">
        <section className="relative overflow-hidden" style={{ background: "linear-gradient(180deg, var(--accent-soft) 0%, #fff 100%)" }}>
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 md:grid-cols-[1.1fr_1fr] md:py-20">
            <div className="flex flex-col justify-center">
              <span className="chip w-fit border-transparent bg-white/70" style={{ color: "var(--accent-ink)" }}>
                <MapPin className="size-3.5" aria-hidden /> {t.service_area}
              </span>
              <h1 className="mt-4 text-4xl font-semibold leading-[1.08] tracking-tight text-balance break-words sm:text-5xl" style={{ color: "var(--accent-ink)" }}>
                {c.headline}
              </h1>
              <p className="mt-4 max-w-xl text-lg leading-relaxed text-black/70 text-pretty">{c.subhead}</p>
              <ul className="mt-6 grid gap-2 sm:grid-cols-2">
                {c.differentiators.map((d) => (
                  <li key={d} className="flex items-start gap-2 text-[15px]">
                    <Check className="mt-0.5 size-4 shrink-0" style={{ color: "var(--accent)" }} aria-hidden /> {d}
                  </li>
                ))}
              </ul>
              <div className="mt-7 flex flex-wrap gap-3">
                <a href="#quote" className="btn-accent px-5 py-3 text-[15px] md:hidden">{c.cta.button}</a>
                <a href={telHref(t.phone)} className="btn-ghost px-5 py-3 text-[15px]"><Phone className="size-4" aria-hidden /> {t.phone}</a>
              </div>
            </div>
            <div id="quote" className="scroll-mt-24">
              <div className="card p-5 shadow-[0_20px_60px_-25px_rgba(0,0,0,0.25)] sm:p-6">
                <h2 className="text-xl font-semibold tracking-tight">{c.cta.heading}</h2>
                <p className="mt-1 mb-5 text-sm text-muted">{c.cta.body}</p>
                {preview ? (
                  <p className="rounded-lg bg-panel px-3 py-6 text-center text-sm text-muted">The quote form goes live when you publish.</p>
                ) : (
                  <QuoteForm tenantId={t.id} businessName={t.business_name} services={c.services.map((s) => s.name)} button={c.cta.button} />
                )}
              </div>
            </div>
          </div>
        </section>

        <section id="services" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-16">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Services</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {c.services.map((s) => (
              <div key={s.name} className="card p-5 transition hover:shadow-md">
                <span className="grid size-10 place-items-center rounded-lg" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>
                  <ServiceIcon name={s.icon} className="size-5" />
                </span>
                <h3 className="mt-4 font-semibold">{s.name}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{s.description}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-y border-line bg-panel">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-[1fr_1.2fr]">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{c.about.heading}</h2>
            <div>
              <p className="whitespace-pre-line text-[17px] leading-relaxed text-black/75">{c.about.body}</p>
              <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-3">
                <div><dt className="text-muted">Service area</dt><dd className="mt-0.5 font-medium">{t.service_area}</dd></div>
                <div><dt className="text-muted">Hours</dt><dd className="mt-0.5 font-medium">{t.hours || "Call for hours"}</dd></div>
                <div><dt className="text-muted">Phone</dt><dd className="mt-0.5 font-medium"><a href={telHref(t.phone)}>{t.phone}</a></dd></div>
              </dl>
            </div>
          </div>
        </section>

        <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-16">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Questions</h2>
          <div className="mt-6 divide-y divide-line rounded-xl border border-line">
            {c.faq.map((f) => (
              <details key={f.q} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {f.q}
                  <span className="text-muted transition group-open:rotate-45" aria-hidden>+</span>
                </summary>
                <p className="mt-2 leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="px-5 pb-16">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 rounded-2xl px-6 py-10 text-white sm:flex-row sm:items-center sm:px-10" style={{ background: "var(--accent)" }}>
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">{c.cta.heading}</h2>
              <p className="mt-1 text-white/80">{c.cta.body}</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <a href="#quote" className="btn bg-white px-5 py-3 text-[15px]" style={{ color: "var(--accent-ink)" }}>{c.cta.button}</a>
              <a href={telHref(t.phone)} className="btn border border-white/40 px-5 py-3 text-[15px] text-white hover:bg-white/10"><Phone className="size-4" aria-hidden /> Call</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <span className="font-medium text-ink">{displayName}</span>
            <span className="inline-flex items-center gap-1"><Clock className="size-3.5" aria-hidden /> {t.hours || "Call for hours"}</span>
            <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" aria-hidden /> {t.service_area}</span>
          </div>
          <div className="break-words font-mono text-xs" title="When this page was last rendered into the cache. It only changes when this business publishes.">
            {preview ? "Draft preview" : <>Published {fmt(site.publishedAt)} · rendered {fmt(site.renderedAt)}</>}
          </div>
        </div>
      </footer>
    </div>
  );
}

function fmt(iso: string) {
  return new Date(iso).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" }) + " CT";
}
