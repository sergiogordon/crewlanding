# Product feedback

Only things I ran into while building this, Dec 3–7, 2026. Each item says what I saw and what would have helped.

1. **Edge Config → Global Config rename is half-way through.** `npm install @vercel/edge-config` prints a deprecation notice pointing at `@vercel/global-config`, but a newly created store still auto-creates an env var called `EDGE_CONFIG`, and the MCP tools and REST paths still say `edge-config`. The new package reads `GLOBAL_CONFIG ?? EDGE_CONFIG`, so it works, but it took a source read to be sure. One sentence in the package README ("existing `EDGE_CONFIG` vars keep working") would settle it.

2. **Next 16.5 warns when `cacheComponents` is on without `partialPrefetching`.** The warning appeared on the first `next dev`. If the pair is the recommended default, `create-next-app` and the Cache Components docs could set both.

3. **Instant-navigation validation and `loading.tsx`.** With Cache Components on, dev logged "encountered uncached data during prerendering or a navigation" for dashboard pages that already had a `loading.tsx` in their segment and a `<Suspense>` in the parent layout. It went away only after wrapping each page's and the shared `[id]` layout's data access in its own `<Suspense>`. The error's "Ways to fix this" list doesn't mention that `loading.tsx` doesn't count for this check, which is what I expected it to do.

4. **BotID under `next start` off-Vercel.** Running a production build locally, `checkBotId()` threw "The 'x-vercel-oidc-token' header is missing" and logged a misconfiguration warning, while `next dev` bypasses cleanly. A local-production bypass (or a clearer message that says "this only works on Vercel or in dev") would make pre-deploy testing easier.

5. **Calling an external service with Vercel OIDC worked well, and deserves more airtime.** The CRM mock on Cloudflare Workers verifies the deployment's OIDC token against the team's public JWKS (`iss`, `aud`, `project_id`), so the app holds no shared secret. `@vercel/oidc`'s `getVercelOidcToken()` was a one-liner. The docs present OIDC mostly for AWS, GCP and Azure; a short "verify Vercel OIDC in your own API" example (JWKS URL, claims to check) would help platform builders.

6. **Writing Global Config from the app still needs a long-lived API token.** Routing writes (`PATCH /v1/edge-config/{id}/items`) need a Vercel access token. I couldn't find a way to use the deployment's OIDC identity or a store-scoped write token instead, so this demo routes new tenants through the database fallback. For multi-tenant platforms, a scoped write credential for one store would remove the most sensitive secret in the app.

7. **Provisioning a Marketplace database isn't possible from the API or MCP tools.** Neon was already installed on the team, but creating a database for a new project needed a dashboard click (Storage → Create Database). Everything else in this build (project, env vars, Global Config store, Blob store, deployments) could be done through the MCP server.

8. **A project created through the MCP `create_git_project` tool returned a schema-mismatch error but was created anyway, without a Git link.** Pushing to `main` then deployed nothing. I deployed with `create_deployment` and a `gitSource` instead. Either a success response or a clear "created, but not linked" would have saved a round of checking.

9. **New projects default to Vercel Authentication on every deployment except custom domains.** Right for most teams, but for a public demo it means the production `*.vercel.app` URL asks reviewers to log in. It wasn't obvious from the project overview which URL a signed-out visitor could open.

10. **Workflow's dev experience was smooth.** `sleep`, `createHook`/`resumeHook`, `RetryableError` with `retryAfter` and `getStepMetadata()` did exactly what the docs said, locally with no extra setup. The one thing I wanted was a per-run step timeline I could link to from my own dashboard; I built one from my own event table instead.

11. **Firewall rule creation through the API returned an internal name.** Adding a rate-limit custom rule with the MCP server's `update_firewall_config` came back `403: You don't have permission to update the seawall config.` The permission may well be right for this account, but "seawall" isn't a name a customer would recognize, and the message doesn't say which role or plan the action needs.

12. **AI Gateway region pinning silently removes every image-only model.** This team's Gateway is pinned to US inference. Every image model I tried (`openai/gpt-image-2`, `bfl/flux-3.1-image`, `xai/grok-imagine-image`, `microsoft/mai-image-2.7-flash`, `meta/muse-image-1.0`, `recraft/recraft-v4.1-flash`) returned `400 No provider ... can serve any of the team's pinned inference regions (us)`. The error message is clear and links to the setting, which helped. What I wanted was to know before choosing: the model catalog shows `regional` pricing for some models, but there is no filter or badge for "servable under my team's pinning", so I found the working option (Gemini image models, which list US regional pricing) by trial. A `servable: true/false` field on the catalog response for the calling team would have saved the round trip.

13. **`useObject` plus `streamText` with `Output.object` made a streamed, typed site preview about forty lines.** The same Zod schema types the stream on the client, validates the final JSON on the server and backs the editor form. The one gap: `useObject` exposes no response headers, so I couldn't pass the saved record's id or the model that answered back with the stream, and used a second server action after `onFinish` instead.

