import type { MetadataRoute } from 'next';
import { env } from '@/lib/env';

export default function robots(): MetadataRoute.Robots {
  return {
    // '/$' is the root page only; everything not listed stays closed.
    // '/start' is open so crawlers can read its noindex and ad reviewers can load it. The last three are the
    // styles, screenshots and share image the public pages are drawn with.
    rules: { userAgent: '*', allow: ['/$', '/demo', '/tools', '/free-calculators', '/electrical', '/plumbing', '/hvac', '/general-carpenter', '/pricing', '/about', '/support', '/founding', '/legal/', '/start', '/_next/static/', '/screens/', '/og-image.png'], disallow: '/' },
    sitemap: `${env.siteUrl()}/sitemap.xml`,
  };
}
