import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const nextConfig: NextConfig = {
  // Enables `use cache`, cacheTag() and updateTag() for per-tenant publishing.
  cacheComponents: true,
  partialPrefetching: true,
  // PGlite is only used for local development when DATABASE_URL is not set.
  serverExternalPackages: ["@electric-sql/pglite"],
  images: {
    remotePatterns: [{ protocol: "https", hostname: "*.public.blob.vercel-storage.com" }],
  },
};

export default withWorkflow(nextConfig);
