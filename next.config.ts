import type { NextConfig } from "next";

// We deliberately use the standard (non-Cache-Components) rendering model:
// every page that reads the login session is rendered fresh on each request,
// so company data is never served stale or cached across users.
const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
