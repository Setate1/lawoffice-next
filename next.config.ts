import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pg is a Node package: keep it out of the bundle and load it at runtime.
  serverExternalPackages: ["pg"],
  poweredByHeader: false,
};

export default nextConfig;
