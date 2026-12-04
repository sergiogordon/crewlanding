import Image from "next/image";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { ArrowDown, ArrowRight, ArrowUpRight, Braces, Check, CircleDot, Clock3, GitBranch, Layers3, Leaf, ShieldCheck, Sparkles, Workflow, Wrench } from "lucide-react";
import { query } from "@/lib/db";
import { appUrl } from "@/lib/hosts";
import styles from "@/components/showcase/presentation.module.css";

export const metadata = {
  title: "LocalSiteKit · Two distinct businesses, one platform",
  description: "A Vercel case study: an agency turns a five-question brief into a branded local business site and follows every synthetic quote through a durable workflow.",
};

const SITES = [
  {
    url: "/s/brazos-valley",
    image: "/showcase/brazos-hero.webp",
    title: "Brazos Valley",
    trade: "Landscaping",
    place: "Granbury & Godley, TX",
    colors: styles.field,
    icon: Leaf,
    note: "Warm typography, outdoor photography and an estimate flow that starts with the yard.",
  },
  {
    url: "/s/cedar-creek",
    image: "/showcase/cedar-hero.webp",
    title: "Cedar Creek",
    trade: "Plumbing",
    place: "Cleburne & Burleson, TX",
    colors: styles.water,
    icon: Wrench,
    note: "A crisp service-first layout and a quote flow that starts with the problem.",
  },
];

const PRODUCTS = [
  { icon: Sparkles, name: "AI SDK + AI Gateway", output: "Brief → editable draft", body: "Structured generation turns an owner’s facts into page copy. Schema validation, model fallback and a labeled template cover failure without publishing anything automatically." },
  { icon: Layers3, name: "Next.js Cache Components", output: "Publish → one tenant", body: "One application serves distinct businesses. Publish updates the edited tenant’s content and invalidates its cache tags; another business’s content is left alone." },
  { icon: Workflow, name: "Vercel Workflow", output: "Quote → follow-up", body: "The app saves the quote, then a durable run logs notice, syncs to an external CRM mock, and waits for a timer or contacted callback. No cron-driven polling loop." },
];

const DEMO = [
  { title: "Draft", text: "Choose a fictional brief in the sandbox. Check the source label so you can tell Gateway output from a template." },
  { title: "Publish", text: "Open the live path, change one detail, and publish again. Compare it with the unchanged second business." },
  { title: "Request", text: "Submit a synthetic quote, then match the CRM receipt shown in Leads to the external mock." },
  { title: "Follow up", text: "Watch the two-minute demo timer record Overdue, then mark the lead contacted to close it." },
];

const ROLLOUT = [
  ["Preview", "Check public paths, both brands and the synthetic quote flow."],
  ["Shadow", "Build one pilot site beside the incumbent; reconcile leads against the CRM."],
  ["Canary", "Point one tenant’s domain to Vercel. Keep its old site ready."],
  ["Cut over", "Expand in batches once lead receipts and follow-up agree."],
  ["Roll back", "Restore the previous route and reconcile pending or failed receipts."],
];

export default function Presentation() {
  const sandboxUrl = appUrl("/sign-in");

  return (
    <div className={styles.page}>
      <a className={styles.skip} href="#main-content">Skip to content</a>
      <header className={styles.header}>
        <div className={styles.shell}>
          <a href="#main-content" className={styles.brand} aria-label="LocalSiteKit home">
            <span className={styles.logomark} aria-hidden><span /><span /></span> LocalSiteKit
          </a>
          <nav aria-label="Case study sections" className={styles.nav}>
            <a href="#showcase">Showcase</a>
            <a href="#architecture">Architecture</a>
            <a href="#rollout">Rollout</a>
          </nav>
          <Link href={sandboxUrl} className={styles.headerCta}>Start sandbox <ArrowUpRight size={16} aria-hidden /></Link>
        </div>
      </header>

      <main id="main-content" tabIndex={-1}>
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className={styles.shell}>
            <div className={styles.heroCopy}>
              <p className={styles.darkEyebrow}><span /> A live Vercel case study <span className={styles.eyebrowRule} /> 01 / LOCAL SERVICES</p>
              <h1 id="hero-title">One platform.<br /><em>Distinct local brands.</em></h1>
              <div className={styles.heroActions}>
                <p>Launch a tailored client site in minutes, then see every quote through to a callback. One shared app for the agency, not one site stack per customer.</p>
                <div className={styles.heroLinks}>
                  <Link href={sandboxUrl} className={styles.primary}>Start a sandbox <ArrowUpRight size={18} aria-hidden /></Link>
                  <a href="#showcase" className={styles.ghost}>Explore both sites <ArrowDown size={16} aria-hidden /></a>
                </div>
              </div>
            </div>

            <div id="showcase" className={styles.showcase} aria-label="Explore two site designs">
              {SITES.map((site, i) => (
                <Link key={site.url} href={site.url} className={`${styles.preview} ${site.colors}`}>
                  <div className={styles.previewTop}>
                    <span><site.icon size={15} aria-hidden /> {site.trade}</span>
                    <span className={styles.previewIndex}>SITE / 0{i + 1}</span>
                  </div>
                  <div className={styles.previewMedia}>
                    <Image src={site.image} alt="" fill sizes="(max-width: 740px) 95vw, (max-width: 1240px) 47vw, 570px" />
                  </div>
                  <div className={styles.previewBody}>
                    <div>
                      <p className={styles.place}>{site.place}</p>
                      <h2>{site.title} {site.trade}</h2>
                      <p className={styles.previewNote}>{site.note}</p>
                    </div>
                    <span className={styles.previewArrow} aria-hidden><ArrowUpRight size={21} /></span>
                  </div>
                </Link>
              ))}
            </div>
            <p className={styles.caption}><span><CircleDot size={13} aria-hidden /> Two fictional businesses</span><span>One deployment · separate content, design and lead feeds</span></p>
          </div>
        </section>

        <Section id="problem" index="01" label="Customer problem" title="A new client shouldn’t mean another stack.">
          <div className={styles.problem}>
            <div>
              <p className={styles.intro}>At the fictional Lone Star Local Marketing, the slow part isn’t figuring out what a customer needs. It’s rebuilding the same infrastructure for each business and tracking leads through a shared inbox.</p>
              <ul className={styles.problemList}>
                <li><Clock3 size={18} aria-hidden /><span><strong>Days to launch.</strong> Copy, page-builder setup and DNS happen per client.</span></li>
                <li><Layers3 size={18} aria-hidden /><span><strong>One login per edit.</strong> Even a new phone number means signing in to another site.</span></li>
                <li><Workflow size={18} aria-hidden /><span><strong>No visible follow-up.</strong> The 9 p.m. quote request waits until someone checks the inbox.</span></li>
              </ul>
            </div>
            <aside className={styles.risk}>
              <span className={styles.riskLabel}>ILLUSTRATIVE SCENARIO</span>
              <strong>$1,000</strong>
              <span>What delayed replies could put at risk</span>
              <p>5 delayed quotes × 20% assumed close rate × $1,000 per job. An example, not a measured result.</p>
            </aside>
          </div>
        </Section>

        <Section id="architecture" index="02" label="System boundary" title="Replace the hosting. Keep the CRM.">
          <div className={styles.boundary}>
            <div><h3>Before <span>MANUAL</span></h3><Flow steps={["≈ 20 individual sites", "Shared email inbox", "Manual follow-up", "Copy into CRM"]} /></div>
            <div className={styles.targetFlow}><h3>After <span>ON VERCEL</span></h3><Flow steps={["One multi-tenant app", "Branded quote form", "Durable follow-up", "External CRM mock"]} /></div>
          </div>
          <p className={styles.explain}>The CRM keeps its role as system of record. Domain registrars, DNS, Google Business Profile and ad accounts remain outside the app.</p>
          <div className={styles.products}>
            {PRODUCTS.map(({ icon: Icon, name, output, body }) => (
              <article key={name}>
                <span className={styles.productIcon}><Icon size={20} aria-hidden /></span>
                <p className={styles.output}>{output}</p>
                <h3>{name}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
          <p className={styles.note}>Supporting controls: routing middleware, Global Config with a database fallback, Postgres, and BotID. Custom domain onboarding and the Firewall rule are not proof points in the live walkthrough.</p>
        </Section>

        <Section id="walkthrough" index="03" label="Reviewer runbook" title="Four steps, no account required.">
          <div className={styles.demo}>
            <ol>
              {DEMO.map((step, i) => (
                <li key={step.title}><span>0{i + 1}</span><div><h3>{step.title}</h3><p>{step.text}</p></div></li>
              ))}
            </ol>
            <aside className={styles.proof}>
              <p className={styles.darkEyebrow}><span /> LIVE vs. FICTIONAL</p>
              <h3>Real systems. Safe sample data.</h3>
              <p><Check size={17} aria-hidden /> <span>Hosted app, model generation, publishing and a network handoff to an independently hosted mock.</span></p>
              <p><ShieldCheck size={17} aria-hidden /> <span>Fictional businesses, illustrative photography and sample contact details. No customer emails or callbacks.</span></p>
              <Link href={sandboxUrl} className={styles.primary}>Start a sandbox <ArrowUpRight size={17} aria-hidden /></Link>
            </aside>
          </div>
        </Section>

        <Section id="rollout" index="04" label="Pilot & measurement" title="Prove it with one client first.">
          <ol className={styles.rollout}>
            {ROLLOUT.map(([title, text], i) => (
              <li key={title}><span>0{i + 1}</span><h3>{title}</h3><p>{text}</p></li>
            ))}
          </ol>
          <div className={styles.targets}>
            <Metric value="< 1 hour" name="Site launch" description="Brief to public publish" />
            <Metric value="100%" name="Follow-up within 24h" description="Receipt and contact timestamps" />
            <Metric value="0" name="Lost leads" description="Reconcile quotes to CRM receipts" />
          </div>
          <p className={styles.note}>Targets, not results: start with three pilot customers over 30 days. Production identity, custom domains, CRM replay, and reporting need further work.</p>
          <Suspense fallback={<p className={styles.note}>Loading live sandbox counters…</p>}><LiveCounters /></Suspense>
        </Section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.shell}>
          <span><GitBranch size={16} aria-hidden /> LocalSiteKit · A Vercel take-home case study</span>
          <a href="https://github.com/sergiogordon/site-builder" target="_blank" rel="noreferrer"><Braces size={16} aria-hidden /> Source on GitHub <ArrowUpRight size={16} aria-hidden /></a>
        </div>
      </footer>
    </div>
  );
}

function Section({ id, index, label, title, children }: { id: string; index: string; label: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className={styles.section} aria-labelledby={`${id}-heading`}>
      <div className={styles.shell}>
        <p className={styles.sectionLabel}><span>{index}</span> {label}</p>
        <h2 id={`${id}-heading`}>{title}</h2>
        <div className={styles.sectionContent}>{children}</div>
      </div>
    </section>
  );
}

function Flow({ steps }: { steps: string[] }) {
  return (
    <ol className={styles.flow}>
      {steps.map((step, i) => (
        <li key={step}><span>{step}</span>{i < steps.length - 1 && <ArrowRight size={15} aria-hidden />}</li>
      ))}
    </ol>
  );
}

function Metric({ name, value, description }: { name: string; value: string; description: string }) {
  return <div><strong>{value}</strong><span>{name}</span><p>{description}</p></div>;
}

async function LiveCounters() {
  await connection();
  const [data] = await query<{ sites: number; leads: number; followed: number }>(
    `select
       (select count(*)::int from tenants) as sites,
       (select count(*)::int from quote_requests) as leads,
       (select count(*)::int from quote_requests where status = 'contacted') as followed`,
  ).catch(() => []);
  if (!data) return null;
  return <p className={styles.liveLine}><CircleDot size={14} aria-hidden /> <strong>Live demo counters</strong> <span>{data.sites} sites · {data.followed} of {data.leads} sample leads marked contacted</span></p>;
}
