import { cacheLife, cacheTag } from "next/cache";
import { query } from "./db";
import type { TenantRow } from "./auth";
import type { SiteContent } from "./content";

export type PublishedSite = {
  tenant: Pick<TenantRow, "id" | "slug" | "business_name" | "trade" | "service_area" | "phone" | "email" | "hours" | "accent" | "logo_url">;
  content: SiteContent;
  publishedAt: string;
  renderedAt: string;
};

export function tenantTag(id: string) {
  return `tenant:${id}`;
}
export function siteKeyTag(key: string) {
  return `site:${key}`;
}

/**
 * Published site for a tenant id or slug. Cached until that tenant publishes:
 * Publish calls updateTag(`tenant:<id>`), which refreshes this business only.
 * renderedAt is captured at cache time, so the footer proves which sites refreshed.
 */
export async function getPublishedSite(key: string): Promise<PublishedSite | null> {
  "use cache";
  cacheLife("max");
  cacheTag(siteKeyTag(key));
  const rows = await query<PublishedSite["tenant"] & { content_json: SiteContent; published_at: string }>(
    `select t.id, t.slug, t.business_name, t.trade, t.service_area, t.phone, t.email, t.hours, t.accent, t.logo_url,
            v.content_json, v.published_at
       from tenants t
       join site_versions v on v.tenant_id = t.id and v.status = 'published'
      where t.id = $1 or t.slug = $1
      order by v.published_at desc
      limit 1`,
    [key],
  );
  const r = rows[0];
  if (!r) return null;
  cacheTag(tenantTag(r.id));
  const { content_json, published_at, ...tenant } = r;
  return {
    tenant,
    content: typeof content_json === "string" ? JSON.parse(content_json) : content_json,
    publishedAt: new Date(published_at).toISOString(),
    renderedAt: new Date().toISOString(),
  };
}
