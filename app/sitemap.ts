import type { MetadataRoute } from "next";
import { CALCULATORS } from '@/lib/calc/registry';

function getSiteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://scopeiron.ca").replace(/\/+$/, "");
}

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = getSiteUrl();
  const now = new Date();
  const staticPaths = ["", "/demo", "/tools", "/pricing", "/about", "/legal/privacy", "/legal/terms"];
  const calcList = Array.isArray(CALCULATORS) ? CALCULATORS : [];
  const calcPaths = calcList.map((c: { id: string }) => `/tools/${c.id}`);
  const allPaths = Array.from(new Set([...staticPaths, ...calcPaths]));

  return allPaths.map((routePath) => ({
    url: `${baseUrl}${routePath}`,
    lastModified: now,
  }));
}
