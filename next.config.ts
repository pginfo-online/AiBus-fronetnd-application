import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  async headers() {
    const development = process.env.NODE_ENV !== "production";
    return [
      {
        source: "/:path*",
        headers: [
          [
            "Content-Security-Policy",
            `default-src 'self'; script-src 'self' 'unsafe-inline' ${development ? "'unsafe-eval' " : ""}https://checkout.razorpay.com https://cdn.razorpay.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://*.razorpay.com; connect-src 'self' https://*.razorpay.com; frame-src https://*.razorpay.com; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self' https://*.razorpay.com`,
          ],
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
