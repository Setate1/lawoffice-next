import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pg is a Node package: keep it out of the bundle and load it at runtime.
  serverExternalPackages: ["pg"],
  poweredByHeader: false,
  // A phone photo of a document is bigger than the 1 MB a server action takes
  // by default. The upload action checks the same ceiling (8 MB) before it
  // stores anything.
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
};

export default nextConfig;
