// Docs truth guard: README/STATUS (and the handoff/roadmap pointers) must state the
// current offer and stack, and must never reintroduce retired claims. If a claim here
// needs to change, change the product truth first, then this test in the same PR.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const DOCS = ['README.md', 'STATUS.md', 'BUILD_HANDOFF.md', 'ROADMAP.md'] as const;
const read = (path: string) => readFileSync(path, 'utf8');

// Retired claims: old trial length, call-based selling, tax wording, old stack.
const BANNED: [string, RegExp][] = [
  ['retired trial length', /\b14[-\s]day\b/i],
  ['call-based selling', /\bdemo call\b|\bbook a (demo|call)\b/i],
  ['tax wording', /\bplus tax\b/i],
  ['old Next.js version', /Next\.js 14\b|14\.2\.35/],
  ['personal Windows path', /[A-Za-z]:\\Users\\/],
];

describe('docs truth', () => {
  for (const doc of DOCS) {
    it(`${doc} carries no retired claims`, () => {
      const text = read(doc);
      for (const [label, pattern] of BANNED) {
        expect(text, `${doc}: ${label}`).not.toMatch(pattern);
      }
    });

    it(`${doc} publishes no contact except support@scopeiron.ca`, () => {
      const text = read(doc);
      const emails = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [];
      for (const email of emails) expect(email.toLowerCase()).toBe('support@scopeiron.ca');
      // North-American phone numbers, with or without separators.
      expect(text).not.toMatch(/\b(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}\b/);
    });
  }

  it.each(['README.md', 'STATUS.md'])('%s states the current offer and stack', (doc) => {
    const text = read(doc);
    // README deliberately does not hard-code the price figure (dashboard.test.ts
    // guards that; lib/plan.ts is the single source). STATUS.md states it.
    const priceTruth = doc === 'STATUS.md' ? '$299 CAD/month' : 'PLAN_PRICE_MONTHLY_CAD';
    for (const truth of [
      priceTruth,
      'whole crew',
      '7-day',
      'no credit card',
      'electrical',
      'plumbing',
      'HVAC',
      'general carpenter',
      'Saskatchewan',
      'Alberta',
      'support@scopeiron.ca',
      'Brevo',
      'release/v1',
      'Next.js 15.5.29',
    ]) {
      expect(text, `${doc} should state: ${truth}`).toContain(truth);
    }
  });

  it('STATUS.md records the deploy and outreach blockers', () => {
    const text = read('STATUS.md');
    expect(text).toMatch(/Vercel Hobby/);
    expect(text).toMatch(/Sending is off/);
    expect(text).toMatch(/seed test has not been run in production/);
  });
});
