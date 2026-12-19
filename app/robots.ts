import type { MetadataRoute } from "next";

const siteUrl = process.env.AIBUS_WEB_ORIGIN || "https://aibus.in";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/account", "/bookings", "/search"],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
