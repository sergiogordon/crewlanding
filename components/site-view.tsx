import type { PublishedSite } from "@/lib/site-data";
import { IndustrySite } from "./industry/industry-site";

/** Published and draft routes use the same storefront; previews never accept quotes. */
export function SiteView({ site, preview = false }: { site: PublishedSite; preview?: boolean }) {
  return <IndustrySite site={site} preview={preview} />;
}
