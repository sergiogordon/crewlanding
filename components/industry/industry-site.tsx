import Image from "next/image";
import {
  ArrowDown, ArrowRight, ArrowUpRight, Check, Clock3, Droplets, Leaf,
  MapPin, Mountain, Phone, Plus, Wrench, Zap,
} from "lucide-react";
import { accentOf } from "@/lib/content";
import type { PublishedSite } from "@/lib/site-data";
import { ServiceIcon } from "../icon";
import { QuoteForm } from "../quote-form";
import styles from "./industry-site.module.css";

type Treatment = "landscaping" | "plumbing" | "roofing" | "electrical" | "general";
type ViewProps = { site: PublishedSite; preview: boolean; treatment: Treatment };
const LANDSCAPE_ASSET = "/showcase/brazos-hero.webp";
const PLUMBING_ASSET = "/showcase/cedar-hero.webp";
const LANDSCAPE_DETAIL = "/showcase/brazos-detail.webp";
const PLUMBING_DETAIL = "/showcase/cedar-detail.webp";

function selectTreatment(t: PublishedSite["tenant"]): Treatment {
  if (t.id === "t_demo_brazos" || /landscap|lawn|garden/i.test(t.trade)) return "landscaping";
  if (t.id === "t_demo_cedar" || /plumb/i.test(t.trade)) return "plumbing";
  if (/roof/i.test(t.trade)) return "roofing";
  return /electric/i.test(t.trade) ? "electrical" : "general";
}

function nameOf(t: PublishedSite["tenant"]) {
  return t.business_name.replace(/\s*\(demo\)\s*/i, "");
}

function telephone(phone: string) {
  return `tel:${phone.replace(/[^0-9+]/g, "")}`;
}

function fmt(iso: string) {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric",
    minute: "2-digit", second: "2-digit",
  }) + " CT";
}

function Mark({ treatment }: { treatment: Treatment }) {
  const Icon = treatment === "landscaping" ? Leaf : treatment === "plumbing" ? Droplets : treatment === "roofing" ? Mountain : treatment === "electrical" ? Zap : Wrench;
  return <Icon size={21} strokeWidth={1.65} aria-hidden="true" />;
}

function Action({ children }: { children: React.ReactNode }) {
  return <a className={styles.primary} href="#quote">{children}<ArrowUpRight size={16} aria-hidden="true" /></a>;
}

function Call({ phone, compact = false }: { phone: string; compact?: boolean }) {
  return (
    <a className={compact ? styles.callCompact : styles.call} href={telephone(phone)} aria-label={`Call ${phone}`}>
      <Phone size={16} strokeWidth={1.8} aria-hidden="true" />
      <span>{phone}</span>
    </a>
  );
}

function Header({ site, treatment }: ViewProps) {
  const t = site.tenant;
  const name = nameOf(t);
  const demo = /\(demo\)/i.test(t.business_name) || t.id.startsWith("t_demo_");
  return (
    <>
      <a className={styles.skip} href="#top">Skip to content</a>
      {demo && (
        <div className={styles.demoBar}>
          <span className={styles.demoDot} aria-hidden="true" />
          <strong>LocalSiteKit showcase</strong>
          <span className={styles.demoDivider} aria-hidden="true">/</span>
          <span>Fictional business. Sample requests only.</span>
        </div>
      )}
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <a className={styles.brand} href="#top">
            <span className={styles.brandMark}>
              {t.logo_url ? <Image src={t.logo_url} alt="" width={42} height={42} unoptimized /> : <Mark treatment={treatment} />}
            </span>
            <span>{name}</span>
          </a>
          <nav aria-label="Main navigation" className={styles.nav}>
            <a href="#services">Services</a>
            <a href="#about">{treatment === "landscaping" ? "Our approach" : "About"}</a>
            <a href="#faq">FAQs</a>
          </nav>
          <div className={styles.headerActions}>
            <Call phone={t.phone} compact />
            <Action>{site.content.cta.button}</Action>
          </div>
        </div>
      </header>
    </>
  );
}

function LandscapeHero({ site }: ViewProps) {
  const { tenant: t, content: c } = site;
  return (
    <section className={styles.landHero} aria-labelledby="site-headline">
      <div className={styles.landIntro}>
        <p className={styles.kicker}><span/> Thoughtful outdoor care</p>
        <h1 id="site-headline">{c.headline}</h1>
        <p className={styles.heroText}>{c.subhead}</p>
        <div className={styles.heroActions}>
          <Action>{c.cta.button}</Action>
          <a className={styles.downLink} href="#services">Explore services <ArrowDown size={15} aria-hidden="true" /></a>
        </div>
        <p className={styles.areaLine}><MapPin size={17} aria-hidden="true" /> {t.service_area}</p>
      </div>
      <figure className={styles.landPhoto}>
        <Image src={LANDSCAPE_ASSET} alt="" fill preload sizes="(max-width: 800px) 100vw, 54vw" />
        <figcaption><Leaf size={16} aria-hidden="true" /> Landscape inspiration <span>01 / OUTDOORS</span></figcaption>
      </figure>
    </section>
  );
}

function PlumbingHero({ site }: ViewProps) {
  const { tenant: t, content: c } = site;
  return (
    <>
      <section className={styles.plumbHero} aria-labelledby="site-headline">
        <Image src={PLUMBING_ASSET} alt="" fill preload sizes="100vw" />
        <div className={styles.plumbTint} />
        <div className={styles.plumbIntro}>
          <p className={styles.kicker}><span/> Residential plumbing</p>
          <h1 id="site-headline">{c.headline}</h1>
          <p className={styles.heroText}>{c.subhead}</p>
          <div className={styles.heroActions}>
            <Action>{c.cta.button}</Action>
            <Call phone={t.phone} />
          </div>
        </div>
        <p className={styles.plumbEdition}><span /> {nameOf(t).replace(/\s+plumbing$/i, "").toUpperCase()} <span className={styles.editionShort}>/ SERVICE DESK</span></p>
      </section>
      <div className={styles.serviceStrip} aria-label="Service details">
        <div className={styles.shell}>
          <p><MapPin size={19} aria-hidden="true" /><span><b>Service area</b>{t.service_area}</span></p>
          <p><Clock3 size={19} aria-hidden="true" /><span><b>Business hours</b>{t.hours || "Call for hours"}</span></p>
          <a href="#services"><ArrowDown size={19} aria-hidden="true" /><span><b>What can we help with?</b>See plumbing services</span></a>
        </div>
      </div>
    </>
  );
}

function TradeHero({ site, treatment }: ViewProps) {
  const { tenant: t, content: c } = site;
  return (
    <section className={styles.tradeHero} aria-labelledby="site-headline">
      <div className={styles.shell}>
        <div>
          <p className={styles.kicker}><span/> {t.trade}</p>
          <h1 id="site-headline">{c.headline}</h1>
          <p className={styles.heroText}>{c.subhead}</p>
          <div className={styles.heroActions}><Action>{c.cta.button}</Action><Call phone={t.phone} /></div>
          <p className={styles.areaLine}><MapPin size={17} aria-hidden="true" /> {t.service_area}</p>
        </div>
        <aside className={styles.tradeAside} aria-label="Explore services">
          <div className={styles.tradeGraphic} aria-hidden="true">
            {treatment === "roofing" || treatment === "electrical"
              ? <Image src={`/showcase/${treatment}-hero.webp`} alt="" fill preload sizes="(max-width: 824px) 90vw, 36vw" />
              : <Mark treatment={treatment} />}
          </div>
          <p className={styles.kicker}><span/> {treatment === "roofing" ? "Roofing services" : treatment === "electrical" ? "Electrical services" : "What we do"}</p>
          <ul>{c.services.slice(0, 3).map((service) => <li key={service.name}><ServiceIcon name={service.icon} className={styles.serviceMini} />{service.name}</li>)}</ul>
          <a href="#services" className={styles.downLink}>See all services <ArrowRight size={16} aria-hidden="true" /></a>
        </aside>
      </div>
    </section>
  );
}

function Services({ site, treatment }: ViewProps) {
  const list = site.content.services;
  const headline = treatment === "landscaping" ? "Good work, season after season." : treatment === "plumbing" ? "Choose what needs fixing." : treatment === "roofing" ? "A clear plan for your roof." : treatment === "electrical" ? "What needs power?" : "The right help for your project.";
  const note = treatment === "landscaping"
    ? "From routine care to the details that make the whole yard feel finished."
    : treatment === "plumbing"
      ? "Start with the problem you’re seeing. Pick the closest match when you request a quote."
      : "Explore the services below, then tell us where you’d like to start.";
  return (
    <section id="services" className={styles.services}>
      <div className={styles.shell}>
        <div className={styles.sectionHead}>
          <div><p className={styles.kicker}><span/> Services</p><h2>{headline}</h2></div>
          <p>{note}</p>
        </div>
        <ul className={styles.serviceList}>
          {list.map((s, i) => (
            <li key={`${s.name}-${i}`} className={styles.service}>
              <div className={styles.serviceTop}>
                <span className={styles.serviceIcon}><ServiceIcon name={s.icon} className={styles.icon} /></span>
                <span className={styles.number}>{String(i + 1).padStart(2, "0")}</span>
              </div>
              <div className={styles.serviceText}><h3>{s.name}</h3><p>{s.description}</p></div>
              <a href="#quote" data-quote-service={s.name} className={styles.serviceLink} aria-label={`Start a quote for ${s.name}`}>Request service <ArrowUpRight size={15} aria-hidden="true" /></a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Approach({ site, treatment }: ViewProps) {
  const { tenant: t, content: c } = site;
  if (treatment === "landscaping") {
    return (
      <section id="about" className={styles.landApproach}>
        <div className={styles.shell}>
          <div className={styles.botanical} data-photo={t.id === "t_demo_brazos" ? "" : undefined} aria-hidden="true">
            {t.id === "t_demo_brazos" && <Image src={LANDSCAPE_DETAIL} alt="" fill sizes="(max-width: 608px) 100vw, 44vw" />}
            <Leaf size={76} strokeWidth={1} />
            <span>{t.id === "t_demo_brazos" ? <>ROOTED IN<br />THE BRAZOS VALLEY</> : <>BUILT FOR<br />YOUR OUTDOORS</>}</span>
          </div>
          <div className={styles.approachCopy}>
            <p className={styles.kicker}><span/> Our approach</p>
            <h2>{c.about.heading}</h2><p>{c.about.body}</p>
            <ul>{c.differentiators.map((d, i) => <li key={`${d}-${i}`}><Check size={17} aria-hidden="true" /> {d}</li>)}</ul>
          </div>
        </div>
      </section>
    );
  }
  return (
    <section id="about" className={styles.tradeApproach}>
      <div className={styles.shell}>
        <div className={styles.approachCopy}>
          <p className={styles.kicker}><span/> {treatment === "plumbing" ? "The people behind the work" : "Meet the team"}</p>
          <h2>{c.about.heading}</h2><p>{c.about.body}</p>
          <p className={styles.areaLine}><MapPin size={16} aria-hidden="true" /> {t.service_area}</p>
        </div>
        <div className={styles.expect}>
          {t.id === "t_demo_cedar" && <div className={styles.plumbDetail}><Image src={PLUMBING_DETAIL} alt="" fill sizes="(max-width: 608px) 100vw, 43vw" /><span>DETAIL / WATER SHUTOFF</span></div>}
          <h3>What to expect</h3>
          <ul>{c.differentiators.map((d, i) => <li key={`${d}-${i}`}><span>{String(i + 1).padStart(2, "0")}</span> {d}</li>)}</ul>
        </div>
      </div>
    </section>
  );
}

function RequestAndFaq({ site, preview, treatment }: ViewProps) {
  const { tenant: t, content: c } = site;
  return (
    <>
      <section id="quote" className={styles.request} aria-labelledby="site-quote-heading">
        <div className={styles.shell}>
          <div className={styles.requestIntro}>
            <p className={styles.kicker}><span/> Get started</p>
            <h2 id="site-quote-heading">{c.cta.heading}</h2>
            <p>{c.cta.body}</p>
            <dl>
              <div><dt><MapPin size={18} aria-hidden="true" /> Serving</dt><dd>{t.service_area}</dd></div>
              <div><dt><Clock3 size={18} aria-hidden="true" /> Hours</dt><dd>{t.hours || "Call for hours"}</dd></div>
            </dl>
          </div>
          <div className={styles.requestForm}>
            {preview ? <p className={styles.previewNotice}>This is a draft. Visitors can send a sample quote after you publish.</p> :
              <QuoteForm tenantId={t.id} businessName={t.business_name} services={c.services.map((s) => s.name)} button={c.cta.button} treatment={treatment} />}
          </div>
        </div>
      </section>
      <section id="faq" className={styles.faq}>
        <div className={styles.shell}>
          <div><p className={styles.kicker}><span/> Good to know</p><h2>Questions & answers.</h2></div>
          <div className={styles.faqList}>
            {c.faq.map((f, i) => (
              <details key={`${f.q}-${i}`}>
                <summary>{f.q}<Plus size={18} aria-hidden="true" /></summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

function Footer({ site, preview, treatment }: ViewProps) {
  const t = site.tenant;
  return (
    <footer className={styles.footer}>
      <div className={styles.shell}>
        <a className={styles.brand} href="#top"><span className={styles.brandMark}><Mark treatment={treatment} /></span><span>{nameOf(t)}</span></a>
        <span>{t.service_area}</span>
        <Call phone={t.phone} />
        <small title="Published version and cache render timestamp">
          {preview ? "Draft preview" : <>Published {fmt(site.publishedAt)} · rendered {fmt(site.renderedAt)}</>}
        </small>
      </div>
    </footer>
  );
}

export function IndustrySite({ site, preview }: { site: PublishedSite; preview: boolean }) {
  const treatment = selectTreatment(site.tenant);
  const a = accentOf(site.tenant.accent);
  const theme = {
    "--accent": a.hex, "--accent-soft": a.soft, "--accent-ink": a.ink,
  } as React.CSSProperties;
  const props = { site, preview, treatment };
  return (
    <div data-industry={treatment} className={`site ${styles.site}`} style={theme}>
      <Header {...props} />
      <main id="top" tabIndex={-1}>
        {treatment === "landscaping" ? <LandscapeHero {...props} /> :
          treatment === "plumbing" ? <PlumbingHero {...props} /> : <TradeHero {...props} />}
        <Services {...props} />
        <Approach {...props} />
        <RequestAndFaq {...props} />
      </main>
      <Footer {...props} />
    </div>
  );
}
