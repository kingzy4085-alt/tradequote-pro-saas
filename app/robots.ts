import type { MetadataRoute } from "next";

function getSiteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://scopeiron.ca").replace(/\/+$/, "");
}

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getSiteUrl();
  return {
    rules: {
      allow: ["/$", "/demo", "/tools", "/pricing", "/about", "/legal/privacy", "/legal/terms"],
      disallow: "/",
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  } as unknown as MetadataRoute.Robots;
}
