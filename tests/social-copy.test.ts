// Guard for docs/social-content.md, the repo source of truth for social copy.
// Docs only: this pack authorizes no posting. The guard keeps publishable copy
// inside the fixed facts (price/trial/trades/contact) and out of banned claims.
// The do-not-claim block lists the banned phrases, so it is stripped before the
// banned-claim scan and asserted separately.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const doc = readFileSync('docs/social-content.md', 'utf8');
const publishable = doc.replace(
  /<!-- guard:do-not-claim:start -->[\s\S]*?<!-- guard:do-not-claim:end -->/,
  '',
);

describe('social content pack: fixed facts', () => {
  it('states the exact offer, trades, region, and public contact', () => {
    for (const text of [
      '$299 CAD/month for the whole crew',
      '7-day trial, no credit card',
      'electrical, plumbing, HVAC, and general carpenter',
      '**Across Canada**: every province and',
      'cold outreach skips Quebec until there is French copy',
      'support@scopeiron.ca',
      'https://scopeiron.ca',
      'faceless, asynchronous, self-serve',
    ]) {
      expect(doc, text).toContain(text);
    }
  });

  it('requires exact approval per actual post and posts nothing by itself', () => {
    expect(doc).toContain("Post nothing from this file without Kyle's exact approval");
    expect(doc).toContain('dated reference price');
    expect(doc).toContain('verified live on scopeiron.ca');
  });

  it('the only dollar amount anywhere is the $299 price', () => {
    expect(new Set(publishable.match(/\$\d[\d,]*/g))).toEqual(new Set(['$299']));
  });

  it('the only email anywhere is the public support address, and there is no phone number', () => {
    const emails = publishable.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [];
    expect(emails.length).toBeGreaterThan(0);
    expect(new Set(emails)).toEqual(new Set(['support@scopeiron.ca']));
    expect(publishable).not.toMatch(/\b(?:\+?1[-. ]?)?\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/);
    expect(publishable).not.toMatch(/\b(?:call|text|phone) (?:us|me) at\b/i);
  });
});

describe('social content pack: completeness', () => {
  it('has exactly 20 numbered faceless hooks', () => {
    const hooks = [...doc.matchAll(/\*\*H(\d\d)\*\*/g)].map((m) => m[1]);
    expect(hooks).toEqual(
      Array.from({ length: 20 }, (_, i) => String(i + 1).padStart(2, '0')),
    );
  });

  it('has ready copy, bios, and a UTM row for every platform', () => {
    for (const platform of [
      'Facebook Page',
      'Facebook Groups',
      'Instagram',
      'TikTok',
      'YouTube Shorts',
      'LinkedIn',
      'Reddit',
      'Threads',
    ]) {
      expect(doc, platform).toContain(platform);
    }
    expect(doc).toContain('### X ');
    expect(doc).toContain('## Bios');
    expect(doc).toContain('## UTM scheme');
    for (const source of [
      'facebook',
      'instagram',
      'tiktok',
      'youtube',
      'linkedin',
      'reddit',
      'x',
      'threads',
    ]) {
      expect(doc, `utm_source ${source}`).toContain(`| ${source} |`);
    }
    expect(doc).toContain('utm_campaign=launch-sk-ab');
    expect(doc).toContain('utm_content=<asset-id>');
  });

  it('has a 14-day calendar and a live-product-only shot list', () => {
    const days = [...doc.matchAll(/^\| (\d+) \|/gm)].map((m) => Number(m[1]));
    expect(days).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
    expect(doc).toContain('## Screenshot / video shot list (live product only)');
    expect(doc).toContain('Demo data only');
    expect([...doc.matchAll(/^\| S\d\d \|/gm)]).toHaveLength(10);
  });

  it('carries the disclosure rules: own product, platform toggles, CASL, no cold DMs', () => {
    for (const text of [
      'Disclosure: I built/run Scope Iron Pro',
      'commercial-content disclosure',
      '#ad — Scope Iron Pro is our own product',
      'CASL',
      'no cold DMs',
      'their rules and mods override this file',
    ]) {
      expect(doc, text).toContain(text);
    }
  });
});

describe('social content pack: banned claims stay out of publishable copy', () => {
  const banned: Array<[string, RegExp]> = [
    ['tax qualifier', /plus tax|tax included|\+ ?(?:GST|PST)/i],
    ['call/demo funnel', /book a (?:demo|call)|schedule a call|talk to sales/i],
    ['invented proof', /trusted by|testimonials?|contractors love|star ratings?/i],
    ['customer counts', /\b\d[\d,]*\+? (?:customers|users|companies|contractors) (?:use|trust|love|rely)/i],
    ['superlatives', /#1|\bbest\b|\bfastest\b|\bcheapest\b/i],
    ['guarantees / outcome claims', /guarantee[ds]?|save \d+ hours|increase profit|payback/i],
    ['discount/founding pricing', /founding (?:offer|price|rate)|locked[- ]in price|limited[- ]time (?:offer|price)/i],
    ['engagement bait', /comment YES|like\/share to unlock/i],
    ['extra trades in positioning', /\broofing\b|\bdrywall\b|\blandscaping\b/i],
  ];

  it.each(banned)('no %s outside the do-not-claim block', (_label, pattern) => {
    expect(publishable).not.toMatch(pattern);
  });

  it('the do-not-claim block itself names the banned categories', () => {
    const block = doc.match(
      /<!-- guard:do-not-claim:start -->([\s\S]*?)<!-- guard:do-not-claim:end -->/,
    )?.[1];
    expect(block).toBeDefined();
    for (const text of ['plus tax', 'book a demo', 'trusted by', '#1', 'guaranteed']) {
      expect(block, text).toContain(text);
    }
  });
});
