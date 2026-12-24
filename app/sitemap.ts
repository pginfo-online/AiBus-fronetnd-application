import type { MetadataRoute } from "next";

const siteUrl = process.env.AIBUS_WEB_ORIGIN || "https://aibus.in";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const staticRoutes = [
    "",
    "/offers",
    "/cancellation-policy",
    "/manage",
    "/help",
  ];
  const popularCorridors = [
    { fromCityId: 4292, toCityId: 4562, from: "Bangalore", to: "Madras" },
    { fromCityId: 4562, toCityId: 4292, from: "Madras", to: "Bangalore" },
    { fromCityId: 4292, toCityId: 5215, from: "Bangalore", to: "Hyderabad" },
    { fromCityId: 5215, toCityId: 4292, from: "Hyderabad", to: "Bangalore" },
  ];

  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(Date.now() + 86_400_000));

  return [
    ...staticRoutes.map((path, idx) => ({
      url: `${siteUrl}${path || "/"}`,
      lastModified: now,
      changeFrequency: idx === 0 ? ("daily" as const) : ("weekly" as const),
      priority: idx === 0 ? 1 : 0.8,
    })),
    ...popularCorridors.map((c) => ({
      url: `${siteUrl}/search?fromCityId=${c.fromCityId}&toCityId=${c.toCityId}&from=${encodeURIComponent(c.from)}&to=${encodeURIComponent(c.to)}&journeyDate=${today}`,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 0.7,
    })),
  ];
}
