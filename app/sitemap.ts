import type { MetadataRoute } from 'next';
import { FIRST_BATCH_PAGES } from '@/app/free-calculators/cities';
import { JOB_PAGES, MONEY_PAGES } from '@/app/free-calculators/jobs';
import { CALCULATORS } from '@/lib/calc/registry';
import { env } from '@/lib/env';
import { FOUNDING_OFFER } from '@/lib/plan';

// Only the public marketing, tool and legal pages; everything else is behind sign-in.
// Built per call so closing the founding offer drops /founding from the sitemap too.
const publicPages = () => ['/', '/demo', '/tools', '/free-calculators', '/electrical', '/plumbing', '/hvac', '/general-carpenter', '/pricing', '/about', '/support', '/legal/terms', '/legal/privacy', ...(FOUNDING_OFFER.enabled ? ['/founding'] : [])];

export default function sitemap(): MetadataRoute.Sitemap {
  const site = env.siteUrl();
  return [...publicPages(), ...[...JOB_PAGES, ...MONEY_PAGES].map((j) => `/free-calculators/${j.slug}`), ...FIRST_BATCH_PAGES.map((p) => `/free-calculators/city/${p.slug}`), ...CALCULATORS.map((c) => `/tools/${c.id}`)].map((path) => ({ url: `${site}${path === '/' ? '' : path}` }));
}
