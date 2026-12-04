# CRM mock (Cloudflare Worker)

Stands in for the agency's real CRM so the quote workflow crosses a real network boundary outside Vercel.
Deployed as `site-builder-crm-mock` on Cloudflare Workers (free plan) with one KV namespace bound as `LEADS`
and three plain variables. There is no shared secret: every call carries the Vercel app's OIDC token, and the
Worker verifies its signature against Vercel's JWKS, plus issuer, audience, expiry and `project_id`.

| Variable | Value |
| --- | --- |
| `OIDC_ISSUER` | `https://oidc.vercel.com/<team-slug>` |
| `OIDC_AUDIENCE` | `https://vercel.com/<team-slug>` |
| `OIDC_PROJECT_ID` | the Vercel project id of the site builder |

See the header of `worker.js` for the endpoints. `POST /admin/outage {"on":true}` makes `/leads` return 503 for
10 minutes so you can watch the workflow retry with backoff and then sync.
