// The path from a visit to a trial: every public trial button is counted, crawlers and link previews can read
// what they need, and each outreach email links to the tool it talks about and says how to start the trial.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import robots from '@/app/robots';
import { isPublicPath } from '@/middleware';
import { loadTemplate } from '@/lib/outreach-email';
import { planPriceMonthly } from '@/lib/plan';
import { ctaUrl, type OutreachTrade } from '@/lib/outreach-sequence';

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.tsx') ? [p] : [];
  });
const PUBLIC_DIRS = ['app/welcome', 'app/start', 'app/pricing', 'app/about', 'app/demo', 'app/tools', 'app/free-calculators', 'app/electrical', 'app/plumbing', 'app/hvac', 'app/general-carpenter', 'components/marketing'];
const sources = PUBLIC_DIRS.flatMap(files).map((p) => [p, readFileSync(p, 'utf8')] as const);

describe('trial buttons are counted', () => {
  it('no public page links to signup without TrialCta', () => {
    const plain = sources
      .filter(([p]) => !p.endsWith('trial-cta.tsx'))
      .filter(([, src]) => /<(Link|a)\b[^>]*href=(\{signupHref\}|["'{`]+\/signup)/.test(src))
      .map(([p]) => p);
    expect(plain).toEqual([]);
  });

  it('every placement is a slug /api/events accepts', () => {
    const named = sources.flatMap(([, src]) => [...src.matchAll(/placement="([^"]+)"/g)].map((m) => m[1]));
    expect(named.length).toBeGreaterThan(15);
    for (const p of named) expect(p).toMatch(/^[a-z0-9-]{1,60}$/);
  });
});

describe('crawlers and link previews', () => {
  const rules = robots().rules as { allow: string[]; disallow: string };

  it('may read the ad page, so its noindex is seen, and the files a public page is drawn with', () => {
    for (const p of ['/start', '/_next/static/', '/screens/', '/og-image.png']) expect(rules.allow).toContain(p);
  });

  it('are still shut out of everything else', () => {
    expect(rules.disallow).toBe('/');
    for (const p of ['/signup', '/login', '/api', '/settings', '/dashboard', '/p/', '/onboarding']) expect(rules.allow.some((a) => p.startsWith(a) || a.startsWith(p))).toBe(false);
    expect(isPublicPath('/start')).toBe(true);
  });
});

describe('outreach emails', () => {
  const TRADES: OutreachTrade[] = ['electrical', 'plumbing', 'hvac', 'carpenter', 'general'];

  it('the last email pitches the holdback calculator and links to it, whatever the trade', () => {
    expect(loadTemplate('step-3-breakup').text).toContain('holdback calculator');
    for (const t of TRADES) {
      const url = new URL(ctaUrl('https://scopeiron.ca', 3, t, 'a'));
      expect(url.pathname).toBe('/free-calculators/holdback');
      expect(url.searchParams.get('utm_campaign')).toBe(`step3-${t}`);
    }
    // Steps 1 and 2 talk about the quote calculator and keep opening the trade's own one.
    for (const step of [1, 2] as const) expect(new URL(ctaUrl('https://scopeiron.ca', step, 'plumbing', 'a')).pathname).toBe('/free-calculators/water-heater-replacement');
  });

  it.each(['step-2-followup', 'step-3-breakup'])('%s says the trial is free, 7 days and needs no card, and never 14 days or tax on top', (name) => {
    const t = loadTemplate(name);
    for (const body of [t.text, t.html]) {
      expect(body).toMatch(/free for 7 days/);
      expect(body).toMatch(/no credit card/);
      expect(body).not.toMatch(/14[- ]day|plus tax|guarantee/i);
    }
  });

  it('states the price once, in the follow-up, so the trial is not a surprise', () => {
    expect(loadTemplate('step-2-followup').text).toContain('{{PRICE}} for the whole crew');
    expect(planPriceMonthly()).toBe('$299 CAD a month');
  });

  it('names only the provinces whose holdback rules we have read', () => {
    const { text } = loadTemplate('step-3-breakup');
    expect(text).toContain('Saskatchewan, Alberta, Manitoba, BC and Ontario');
    expect(text).not.toContain('province by province');
  });
});
