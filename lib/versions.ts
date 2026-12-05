import { query, newId } from "./db";

/**
 * Site version writes. Each is ONE statement, so it commits atomically: readers
 * (the live site, the dashboard) never see the live version archived without its
 * replacement already published.
 */

/** Replaces the tenant's draft. */
export async function replaceDraft(tenantId: string, contentJson: string, source: string) {
  await query(
    `with removed as (delete from site_versions where tenant_id = $1 and status = 'draft')
     insert into site_versions (id, tenant_id, content_json, status, source) values ($2, $1, $3, 'draft', $4)`,
    [tenantId, newId("v"), contentJson, source],
  );
}

/**
 * Publishes exactly the content passed in (what this request validated), not
 * whatever draft happens to exist. The tenant row lock serializes concurrent
 * publishes; the previous live version is archived in the same statement that
 * inserts its replacement, and the consumed draft goes with it.
 * Returns false if the tenant no longer exists.
 */
export async function publishContent(tenantId: string, contentJson: string): Promise<boolean> {
  const rows = await query(
    `with lock as (select id from tenants where id = $1 for update),
          archived as (
            update site_versions set status = 'archived'
             where tenant_id = $1 and status = 'published' and exists (select 1 from lock)
          ),
          drafts as (delete from site_versions where tenant_id = $1 and status = 'draft' and exists (select 1 from lock)),
          launched as (update tenants set launched_at = coalesce(launched_at, now()) where id = $1)
     insert into site_versions (id, tenant_id, content_json, status, source, published_at)
     select $2, $1, $3, 'published', 'manual', now() from lock
     returning id`,
    [tenantId, newId("v"), contentJson],
  );
  return rows.length > 0;
}
