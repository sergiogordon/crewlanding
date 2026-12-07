import Image from "next/image";
import { Suspense } from "react";
import { connection } from "next/server";
import { ArrowUpRight, ScanLine } from "lucide-react";
import QRCode from "qrcode";
import { Compare } from "@/components/estimate/compare";
import { getPublishedSite } from "@/lib/site-data";
import { HERO_SAMPLE } from "@/lib/estimate/samples";
import { query } from "@/lib/db";

export function PilotPlate({ yard }: { yard: string }) {
  return (
    <figure className="pilot-plate">
      <div className="plate-photo">
        <Image
          src="/showcase/brazos-hero.webp"
          fill
          priority
          sizes="(min-width: 840px) 50vw, 100vw"
          alt="Stone pathway through native planting beneath a Texas oak"
          className="object-cover"
        />
        <span className="plate-tag">
          <ScanLine size={14} /> LANDSCAPE STUDY
        </span>
        <div className="plant-tag">
          <i aria-hidden />
          Native planting
        </div>
      </div>
      <figcaption>
        <span>
          <b>Brazos Valley Landscaping</b>
          <small>GODLEY, TX &nbsp; / &nbsp; PILOT PARTNER</small>
        </span>
        <a href={yard} aria-label="Visit the Brazos Valley landscaping pilot">
          <ArrowUpRight size={20} />
        </a>
      </figcaption>
    </figure>
  );
}
async function Featured() {
  const site = await getPublishedSite("brazos-valley").catch(() => null);
  const pair = site?.tenant.featured ?? HERO_SAMPLE;
  return <Compare before={pair.src} after={pair.after} alt="A front yard" />;
}
export function PilotStudy() {
  return (
    <figure>
      <Suspense
        fallback={
          <Compare
            before={HERO_SAMPLE.src}
            after={HERO_SAMPLE.after}
            alt="Sample yard"
          />
        }
      >
        <Featured />
      </Suspense>
      <figcaption className="field-note">
        Drag the handle or use the arrow keys. The rendering illustrates a
        concept, not completed work.
      </figcaption>
    </figure>
  );
}
export async function PilotReceipts() {
  await connection();
  const [data] = await query<{ leads: number; sent: number; synced: number }>(
    `select count(*) filter (where token is not null)::int as leads, count(*) filter (where estimate_status='sent')::int as sent, count(*) filter (where crm_status='synced')::int as synced from quote_requests`,
  ).catch(() => []);
  return data ? (
    <p className="field-note">
      Live demo activity: {data.sent} estimates sent · {data.leads} sample
      requests · {data.synced} CRM receipts
    </p>
  ) : null;
}
export async function MobileSample({ url }: { url: string }) {
  if (!/^https?:\/\//.test(url)) return null;
  const src = await QRCode.toDataURL(url);
  return (
    <p className="scan-sample">
      <Image
        src={src}
        alt="QR code linking to the sample estimate"
        width={56}
        height={56}
      />{" "}
      Open the sample on your phone
    </p>
  );
}
