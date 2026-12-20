// Help centre: one shared source for /support and in-app How to Use, honest async-support
// expectations, and claim guardrails (trial, price, contact rules, no invented SLA).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ASYNC_EXPECTATIONS,
  GETTING_STARTED_PATH,
  HELP_ARTICLES,
  HELP_CATEGORIES,
  PUBLIC_SUPPORT_EMAIL,
  SUPPORT_MESSAGE_TEMPLATE,
  searchHelp,
} from '@/lib/help-content';
import { getModule } from '@/lib/modules';
import { PLAN_PRICE_MONTHLY_CAD } from '@/lib/plan';

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const HELP_SOURCES = [
  'lib/help-content.ts',
  'components/help/help-center.tsx',
  'components/support-contact.tsx',
  'app/support/page.tsx',
  'app/(app)/help/page.tsx',
];

describe('help search', () => {
  it('returns everything for an empty query', () => {
    expect(searchHelp('')).toHaveLength(HELP_ARTICLES.length);
    expect(searchHelp('   ')).toHaveLength(HELP_ARTICLES.length);
  });

  it('finds troubleshooting by the words a contractor would type', () => {
    expect(searchHelp("can't sign in")[0]?.id).toBe('cant-sign-in');
    expect(searchHelp('proposal link expired')[0]?.id).toBe('proposal-link');
    expect(searchHelp('holdback')[0]?.id).toBe('holdback-explained');
    expect(searchHelp('cancel export data').map((a) => a.id)).toContain('cancel-and-data');
  });

  it('requires every word to match and returns nothing for nonsense', () => {
    expect(searchHelp('holdback zzzqqq')).toEqual([]);
    expect(searchHelp('zzzqqq')).toEqual([]);
  });

  it('covers every category with unique ids', () => {
    expect(new Set(HELP_ARTICLES.map((a) => a.id)).size).toBe(HELP_ARTICLES.length);
    for (const category of HELP_CATEGORIES) {
      expect(HELP_ARTICLES.some((a) => a.category === category), category).toBe(true);
    }
  });
});

describe('help claims stay true', () => {
  const copy = HELP_ARTICLES.flatMap((a) => [a.question, ...a.answer]).join('\n');

  it('states the real trial and price, from the plan source', () => {
    expect(copy).toContain('7-day free trial');
    expect(copy).toContain('no credit card');
    expect(copy).toContain(`$${PLAN_PRICE_MONTHLY_CAD} CAD a month`);
    expect(copy).not.toMatch(/\b(14|30)[- ]day (free )?trial/i);
  });

  it('never says plus tax and never promises a response time', () => {
    expect(copy).not.toMatch(/plus tax|\+ ?tax/i);
    expect(copy).not.toMatch(/within \d+ (hours?|business days?)/i);
    expect(copy).not.toMatch(/respond(s|ing)? (in|within) \d/i);
    expect(ASYNC_EXPECTATIONS.join(' ')).toMatch(/do not publish a response-time promise/i);
  });

  it('is written-only support: no phone, video or demo-call offer', () => {
    expect(copy).toMatch(/no phone line, no video call and no demo to book/i);
    expect(copy).not.toMatch(/book a (call|demo)|schedule a (call|demo)|call us|phone support/i);
    expect(copy).not.toMatch(/\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/);
  });

  it('keeps calculator pricing honest and tax copy educational', () => {
    expect(copy).toMatch(/dated reference baselines/i);
    expect(copy).toMatch(/not a quote/i);
    expect(copy).toMatch(/confirm .* with your supplier/i);
    expect(copy).toMatch(/not legal or tax advice/i);
    expect(copy).toMatch(/not tax advice/i);
  });

  it('only ever shows the public support address', () => {
    expect(PUBLIC_SUPPORT_EMAIL).toBe('support@scopeiron.ca');
    for (const source of HELP_SOURCES) {
      const emails = (read(source).match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? []).map((e) => e.replace(/\.$/, ''));
      for (const email of emails) expect(email, source).toBe(PUBLIC_SUPPORT_EMAIL);
    }
  });

  it('asks for what support needs and warns against sending secrets', () => {
    expect(SUPPORT_MESSAGE_TEMPLATE).toMatch(/Page I was on/);
    expect(SUPPORT_MESSAGE_TEMPLATE).toMatch(/Error reference/);
    expect(ASYNC_EXPECTATIONS.join(' ')).toMatch(/Never send passwords/i);
  });
});

describe('help links are not dead ends', () => {
  // Route groups: a public href may live under app/, app/(app)/ or app/(auth)/.
  const routeExists = (href: string) => {
    const path = href.replace(/^\//, '');
    return (
      ['', '(app)/', '(auth)/'].some((group) => existsSync(join(root, 'app', group + path, 'page.tsx'))) ||
      // Module list pages (estimates, proposals, invoices…) render through app/(app)/[module].
      (!path.includes('/') && getModule(path) !== undefined)
    );
  };

  it('every article and getting-started link resolves to a page', () => {
    const hrefs = [
      ...HELP_ARTICLES.flatMap((a) => (a.links ?? []).map((l) => l.href)),
      ...GETTING_STARTED_PATH.map((s) => s.href),
    ];
    for (const href of hrefs) expect(routeExists(href), href).toBe(true);
  });

  it('the getting-started path runs calculator to invoice', () => {
    expect(GETTING_STARTED_PATH.map((s) => s.title)).toEqual([
      'Price it free',
      'Start the trial',
      'Build the estimate',
      'Send the proposal',
      'Bill the work',
    ]);
  });

  it('both pages always show a contact, even with no support env set', () => {
    for (const source of ['app/support/page.tsx', 'app/(app)/help/page.tsx']) {
      expect(read(source), source).toContain('?? PUBLIC_SUPPORT_EMAIL');
      expect(read(source), source).toContain('HelpCenter');
    }
  });
});
