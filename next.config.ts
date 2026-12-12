import type { NextConfig } from "next";

// Every page is per-user and dynamic, so Cache Components stay off.
const nextConfig: NextConfig = {
  // The schema file is read at runtime to set up a fresh database.
  outputFileTracingIncludes: { "/**": ["./db/migrations/**"] },
  serverExternalPackages: ["nodemailer", "web-push"],
  // Photos are shrunk in the browser first; this leaves room for a PDF bill.
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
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
