import type { NextConfig } from "next";

// Static security headers. The Content-Security-Policy (with a per-request nonce) is set in src/proxy.ts.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const nextConfig: NextConfig = {
  // Every page is rendered per request (needed for CSP nonces and session checks), so Cache Components is off.
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  serverExternalPackages: ["better-sqlite3", "@node-rs/argon2", "sharp"],
  // Never copy the local database, photos or sources into the deployable output.
  outputFileTracingExcludes: { "*": ["./data/**/*", "./src/**/*", "./docs/**/*", "./tests/**/*", "./scripts/**/*"] },
  experimental: {
    // Photo uploads: several phone photos in one request. Keep both at Caddy's request_body max_size.
    // The proxy limit matters too: src/proxy.ts makes Next.js buffer the body, and past this size it
    // silently cuts the form short, which fails the upload with "Unexpected end of form".
    serverActions: { bodySizeLimit: "64mb" },
    proxyClientMaxBodySize: "64mb",
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
