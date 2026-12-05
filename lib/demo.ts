/**
 * Demo safety switches.
 *
 * By default the public demo never stores a real person's contact details and
 * never sends email: the server swaps in a sample persona. Set
 * DEMO_REAL_CONTACT=true (with RESEND_API_KEY and EMAIL_FROM) for a private
 * rehearsal where the estimate should really land in an inbox.
 */
export const SAMPLE_CONTACT = {
  name: "Jordan Sample",
  phone: "(254) 555-0142",
  email: "jordan.sample@example.com",
  address: "412 Pecan Bend, Godley, TX",
} as const;

export function realContactAllowed() {
  return process.env.DEMO_REAL_CONTACT === "true";
}

/** How long the outage drill holds the CRM "down" for one workspace. */
export const DRILL_SECONDS = 45;
