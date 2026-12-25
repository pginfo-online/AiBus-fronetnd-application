import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  async headers() {
    const development = process.env.NODE_ENV !== "production";
    const csp = [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline' ${development ? "'unsafe-eval' " : ""}https://sdk.cashfree.com https://*.cashfree.com`,
      "style-src 'self' 'unsafe-inline' https://sdk.cashfree.com https://*.cashfree.com",
      "font-src 'self' https://sdk.cashfree.com https://*.cashfree.com data:",
      "img-src 'self' data: blob: https://*.cashfree.com",
      "connect-src 'self' https://sdk.cashfree.com https://*.cashfree.com",
      "frame-src https://sdk.cashfree.com https://*.cashfree.com",
      "worker-src 'self' blob:",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self' https:",
    ].join("; ");

    return [
      {
        source: "/:path*",
        headers: [
          ["Content-Security-Policy", csp],
          ["X-Frame-Options", "DENY"],
          ["X-Content-Type-Options", "nosniff"],
          ["Referrer-Policy", "strict-origin-when-cross-origin"],
          ["Permissions-Policy", "camera=(), microphone=(), geolocation=()"],
        ].map(([key, value]) => ({ key, value })),
      },
    ];
  },
};

export default nextConfig;
