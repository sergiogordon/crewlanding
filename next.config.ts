import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";
import { withEve } from "eve/next";

const nextConfig: NextConfig = {
  // Enables `use cache`, cacheTag() and updateTag() for per-tenant publishing.
  cacheComponents: true,
  partialPrefetching: true,
  // PGlite is only used for local development when DATABASE_URL is not set.
  serverExternalPackages: ["@electric-sql/pglite"],
  // The preview self-test reads one bundled sample photo from disk.
  outputFileTracingIncludes: { "/api/admin/selftest": ["./public/samples/yard-front.jpg"] },
  async rewrites() {
    return [{ source: "/deck", destination: "/deck.html" }];
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "*.public.blob.vercel-storage.com" }],
  },
};

// The designer concierge is an Eve agent (agent/) hosted by this Next.js app at /eve/v1/*.
const withBoth = async (phase: string, ctx: { defaultConfig: NextConfig }) => {
  // EVE_DISABLED=1 builds and runs the site without the agent (it needs AI Gateway at startup).
  // The concierge then answers with its built-in interpreter.
  const eveConfig = process.env.EVE_DISABLED === "1" ? nextConfig : await withEve(nextConfig)(phase, ctx);
  return withWorkflow(eveConfig)(phase, ctx);
};
export default withBoth;
