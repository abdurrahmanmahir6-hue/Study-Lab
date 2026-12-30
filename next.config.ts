import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // better-sqlite3 is a native Node addon: load it via Node.js require
  // instead of bundling it into Server Components (also in Next's default
  // external list; listed explicitly so the intent survives upgrades).
  serverExternalPackages: ["better-sqlite3"],
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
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
