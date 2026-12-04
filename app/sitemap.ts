import fs from "node:fs";
import path from "node:path";
import type { MetadataRoute } from "next";
import { CALCULATORS } from "@/lib/calc/registry";

function getSiteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://scopeiron.ca").replace(/\/+$/, "");
}

function getCompareSlugs(): string[] {
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), "data", "seo-pages.json"), "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((p: { slug?: string }) => String(p.slug || "").trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = getSiteUrl();
  const now = new Date();
  const staticPaths = ["", "/demo", "/tools", "/pricing", "/about", "/legal/privacy", "/legal/terms"];
  const calcList = Array.isArray(CALCULATORS) ? CALCULATORS : [];
  const calcPaths = calcList.map((c: { id: string }) => `/tools/${c.id}`);
  const comparePaths = getCompareSlugs().map((slug) => `/compare/${slug}`);
  const allPaths = Array.from(new Set([...staticPaths, ...calcPaths, ...comparePaths]));

  return allPaths.map((routePath) => ({
    url: `${baseUrl}${routePath}`,
    lastModified: now,
  }));
}
