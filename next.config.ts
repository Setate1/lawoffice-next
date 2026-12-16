import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pg is a Node package: keep it out of the bundle and load it at runtime.
  serverExternalPackages: ["pg"],
  poweredByHeader: false,
  // A phone photo of a document is bigger than the 1 MB a server action takes
  // by default. The upload action checks the same ceiling (8 MB) before it
  // stores anything.
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
  // Four headers that cost nothing and close the usual holes: no framing of
  // this site by another one, no type sniffing on the files route, no referrer
  // leaking a case number to another site, and no camera or microphone for
  // scripts. The viewer's iframe is the same origin, so it still works.
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
