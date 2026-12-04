import { query } from "./db";
import { DEMO_ORG_ID } from "./auth";
import { SiteContentSchema, type SiteContent } from "./content";

/**
 * Two synthetic demo businesses for the showcase org. Every name, phone number
 * (555-01xx range), lead and line of copy is made up.
 */
const BRAZOS: SiteContent = {
  headline: "Lawns and landscapes cared for like they're our own",
  subhead: "Weekly mowing, beds, irrigation and tree work across Granbury, Godley and Hood County. Same crew every visit, and a text the day before we come.",
  services: [
    { name: "Weekly mowing", description: "Mow, edge, string-trim and blow every visit, on the same day each week through the growing season.", icon: "leaf" },
    { name: "Flower beds and mulch", description: "Seasonal color, fresh mulch and weeding so the front of the house looks finished all year.", icon: "sprout" },
    { name: "Irrigation repair", description: "Broken heads, leaks and zone problems found and fixed, plus a controller schedule that fits Texas summers.", icon: "droplets" },
    { name: "Tree and shrub trimming", description: "Shaping, raising canopies off the roof and clearing limbs before storm season.", icon: "trees" },
  ],
  differentiators: [
    "Same crew every visit",
    "A text the day before we come",
    "The owner walks every new job",
    "Clear quote before any work starts",
  ],
  about: {
    heading: "A local crew, not a call center",
    body: "Brazos Valley Landscaping is a small, owner-run crew serving homeowners around Granbury and Godley. You'll see the same faces every week, and if something isn't right you can call the owner directly. We'd rather keep a yard for ten years than win it for one season.",
  },
  faq: [
    { q: "Do you sign contracts?", a: "No long-term contract. Weekly mowing is month to month, and you can pause it in winter." },
    { q: "What areas do you cover?", a: "Granbury, Godley, Cresson, Tolar and most of Hood County. Ask if you're just outside it." },
    { q: "How fast can you start?", a: "Most new mowing customers start within a week. Repairs like a broken sprinkler head are usually scheduled in a day or two." },
    { q: "Do I need to be home?", a: "No. Just leave the gate unlocked and we'll text when we're done." },
  ],
  cta: { heading: "Get a free yard quote", body: "Tell us what you need and the owner will call you back, usually the same day.", button: "Get my free quote" },
  seo: { title: "Brazos Valley Landscaping | Lawn care in Granbury and Godley, TX", description: "Weekly mowing, flower beds, irrigation repair and tree trimming in Granbury, Godley and Hood County. Same crew every visit." },
};

const CEDAR: SiteContent = {
  headline: "Plumbing fixed right the first time in Cleburne and Burleson",
  subhead: "Leaks, water heaters, slow drains and fixture installs for homes in Johnson County. We explain the fix and the price before we pick up a wrench.",
  services: [
    { name: "Leak repair", description: "Under-sink, wall and slab leaks traced and repaired, with the wall patched back when we're done.", icon: "droplets" },
    { name: "Water heaters", description: "Tank and tankless repair or replacement, hauled away and installed the same day when it's in stock.", icon: "flame" },
    { name: "Drain cleaning", description: "Slow kitchen and bath drains cleared, plus camera inspection when a line keeps backing up.", icon: "wrench" },
    { name: "Fixture installs", description: "Faucets, toilets, disposals and shut-off valves installed cleanly and checked for leaks.", icon: "hammer" },
    { name: "Repipes", description: "Whole-home or partial repipes for older galvanized lines, planned around your schedule.", icon: "ruler" },
  ],
  differentiators: ["Price explained before work starts", "Shoe covers and drop cloths every time", "We call when we're 30 minutes out"],
  about: {
    heading: "Neighbors who happen to be plumbers",
    body: "Cedar Creek Plumbing is a two-truck shop serving Cleburne, Burleson, Joshua and Keene. We keep the team small on purpose so the person who quotes your job is the person who does it. No upsell scripts, just the fix you need and an honest answer when it can wait.",
  },
  faq: [
    { q: "Do you charge to come out?", a: "We'll tell you on the phone what the visit costs before we book it, so there are no surprises." },
    { q: "Can you come today?", a: "Often, yes. Send a quote request or call early in the day and we'll tell you the soonest window." },
    { q: "Which areas do you serve?", a: "Cleburne, Burleson, Joshua, Keene, Alvarado and nearby Johnson County." },
  ],
  cta: { heading: "Request a plumbing quote", body: "Describe the problem and we'll call you back with the soonest time we can come.", button: "Request a quote" },
  seo: { title: "Cedar Creek Plumbing | Plumber in Cleburne and Burleson, TX", description: "Leak repair, water heaters, drain cleaning and fixture installs in Cleburne, Burleson and Johnson County. Price explained before work starts." },
};

type SeedTenant = { id: string; slug: string; name: string; trade: string; area: string; phone: string; hours: string; accent: string; followUp: number; content: SiteContent };

export const DEMO_TENANTS: SeedTenant[] = [
  { id: "t_demo_brazos", slug: "brazos-valley", name: "Brazos Valley Landscaping (demo)", trade: "Landscaping", area: "Granbury, Godley and Hood County, TX", phone: "(254) 555-0142", hours: "Mon–Sat, 7am–6pm", accent: "forest", followUp: 2, content: BRAZOS },
  { id: "t_demo_cedar", slug: "cedar-creek", name: "Cedar Creek Plumbing (demo)", trade: "Plumbing", area: "Cleburne, Burleson and Johnson County, TX", phone: "(817) 555-0119", hours: "Mon–Fri, 7am–7pm · emergencies Sat", accent: "ocean", followUp: 2, content: CEDAR },
];

const SAMPLE_LEADS = [
  { tenant: "t_demo_brazos", name: "Dana Whitfield", phone: "(254) 555-0188", service: "Weekly mowing", message: "Half-acre lot, front and back. Looking to start next week.", hoursAgo: 30, contactedAfterMin: 22 },
  { tenant: "t_demo_brazos", name: "Marcus Lee", phone: "(254) 555-0164", service: "Irrigation repair", message: "Zone 3 isn't coming on and there's a soggy spot by the driveway.", hoursAgo: 52, contactedAfterMin: 75 },
  { tenant: "t_demo_cedar", name: "Priya Raman", phone: "(817) 555-0171", service: "Water heaters", message: "40 gallon tank is leaking from the bottom.", hoursAgo: 20, contactedAfterMin: 12 },
];

export async function seedDemo() {
  for (const t of DEMO_TENANTS) SiteContentSchema.parse(t.content);
  await query("delete from tenants where org_id = $1", [DEMO_ORG_ID]);
  for (const t of DEMO_TENANTS) {
    await query(
      `insert into tenants (id, slug, business_name, trade, service_area, phone, hours, accent, org_id, follow_up_minutes, launched_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now())`,
      [t.id, t.slug, t.name, t.trade, t.area, t.phone, t.hours, t.accent, DEMO_ORG_ID, t.followUp],
    );
    await query(
      "insert into site_versions (id, tenant_id, content_json, status, source, published_at) values ($1,$2,$3,'published','seed', now())",
      [`v_seed_${t.id}`, t.id, JSON.stringify(t.content)],
    );
  }
  let n = 0;
  for (const l of SAMPLE_LEADS) {
    const id = `q_seed_${++n}`;
    await query(
      `insert into quote_requests (id, tenant_id, name, phone, service, message, status, crm_status, created_at, contacted_at)
       values ($1,$2,$3,$4,$5,$6,'contacted','synced', now() - make_interval(hours => $7), now() - make_interval(hours => $7) + make_interval(mins => $8))`,
      [id, l.tenant, l.name, l.phone, l.service, l.message, l.hoursAgo, l.contactedAfterMin],
    );
    const steps: [string, number, string | null][] = [
      ["received", 0, null], ["workflow_started", 0, null], ["owner_notified", 0, "in-app inbox"], ["crm_synced", 0, "sample lead"], ["waiting", 0, null], ["contacted", l.contactedAfterMin, null],
    ];
    for (const [type, min, detail] of steps) {
      await query(
        "insert into lead_events (quote_id, type, detail, at) values ($1,$2,$3, now() - make_interval(hours => $4) + make_interval(mins => $5))",
        [id, type, detail, l.hoursAgo, min],
      );
    }
  }
  return { tenants: DEMO_TENANTS.map((t) => t.slug), leads: SAMPLE_LEADS.length };
}
