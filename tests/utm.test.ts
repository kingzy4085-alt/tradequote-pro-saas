// The link builder and the capture side must agree: whatever buildUtmUrl puts on a link, firstTouch keeps.
import { describe, expect, it } from 'vitest';
import { AttributionSchema, firstTouch, lastTouch } from '@/lib/attribution';
import { campaignFor, campaignOfSend, ctaUrl, templateFor, tradeOf, variantTag } from '@/lib/outreach-sequence';
import { provinceFromParams } from '@/lib/provinces';
import { buildUtmUrl, utmTagsOf, UtmTagError } from '@/lib/utm';

const tags = { utm_source: 'outreach', utm_medium: 'email', utm_campaign: 'step1-electrical', utm_content: 'subject-a' };

describe('buildUtmUrl', () => {
  it('adds the tags in a fixed order and keeps other parameters', () => {
    expect(buildUtmUrl('https://scopeiron.ca/free-calculators?trade=electrical', tags)).toBe(
      'https://scopeiron.ca/free-calculators?trade=electrical&utm_source=outreach&utm_medium=email&utm_campaign=step1-electrical&utm_content=subject-a',
    );
  });

  it('replaces utm tags already on the base instead of doubling them', () => {
    const url = buildUtmUrl('https://scopeiron.ca/x?utm_campaign=old&utm_term=stale', tags);
    expect(new URL(url).searchParams.getAll('utm_campaign')).toEqual(['step1-electrical']);
    expect(new URL(url).searchParams.has('utm_term')).toBe(false);
  });

  it('lowercases and trims, like the capture side', () => {
    expect(utmTagsOf(buildUtmUrl('https://scopeiron.ca/', { ...tags, utm_campaign: '  Step1-Electrical ' })).utm_campaign).toBe('step1-electrical');
  });

  it.each([
    ['an address', 'kyle@example.com'],
    ['a phone number', '306-555-1234-x'],
    ['spaces', 'spring sale'],
    ['a URL', 'https://evil.test'],
    ['too long', 'a'.repeat(151)],
  ])('refuses a campaign that is %s', (_why, utm_campaign) => {
    expect(() => buildUtmUrl('https://scopeiron.ca/', { ...tags, utm_campaign })).toThrow(UtmTagError);
  });

  it('requires source, medium and campaign; content and term are optional', () => {
    expect(() => buildUtmUrl('https://scopeiron.ca/', { ...tags, utm_source: '' })).toThrow(/utm_source is required/);
    expect(buildUtmUrl('https://scopeiron.ca/', { utm_source: 'a', utm_medium: 'b', utm_campaign: 'c' })).toBe('https://scopeiron.ca/?utm_source=a&utm_medium=b&utm_campaign=c');
  });

  it('only builds http(s) links', () => {
    expect(() => buildUtmUrl('javascript:alert(1)', tags)).toThrow(UtmTagError);
    expect(() => buildUtmUrl('/relative', tags)).toThrow(UtmTagError);
  });

  it('builds links whose tags survive capture, first and last touch, into the signup record', () => {
    const url = new URL(buildUtmUrl('https://scopeiron.ca/free-calculators/200a-service-upgrade', tags));
    const page = { search: url.search, pathname: url.pathname, referrer: '', host: url.host, now: '2026-12-25T00:00:00.000Z' };
    const first = firstTouch({}, page);
    const saved = AttributionSchema.parse({ ...first, ...lastTouch(page) });
    expect(saved).toMatchObject({ utm_source: 'outreach', utm_medium: 'email', utm_campaign: 'step1-electrical', utm_content: 'subject-a', last_utm_campaign: 'step1-electrical' });
  });
});

describe('outreach CTA links', () => {
  it('are unchanged by moving onto buildUtmUrl', () => {
    expect(ctaUrl('https://scopeiron.ca/', 1, 'electrical', 'a')).toBe(
      'https://scopeiron.ca/free-calculators/200a-service-upgrade?utm_source=outreach&utm_medium=email&utm_campaign=step1-electrical&utm_content=subject-a',
    );
    // Step 3 pitches the holdback calculator, so that is the page it opens (tests/growth-funnel.test.ts)
    expect(ctaUrl('https://scopeiron.ca', 3, 'general', 'b')).toBe('https://scopeiron.ca/free-calculators/holdback?utm_source=outreach&utm_medium=email&utm_campaign=step3-general&utm_content=subject-b');
  });

  it('open the calculator in the contractor’s own province, with the same campaign tags', () => {
    for (const step of [1, 2, 3] as const) {
      const plain = ctaUrl('https://scopeiron.ca', step, 'electrical', 'a');
      const local = ctaUrl('https://scopeiron.ca', step, 'electrical', 'a', 'AB');
      expect(provinceFromParams(new URL(local).searchParams)).toBe('AB');
      expect(new URL(local).pathname).toBe(new URL(plain).pathname);
      expect(utmTagsOf(local)).toEqual(utmTagsOf(plain));
      // A lead with no province, or one we can't read, gets the plain link
      for (const none of [undefined, null, '', ' ', 'zz', 'Ontario, Canada']) expect(ctaUrl('https://scopeiron.ca', step, 'electrical', 'a', none)).toBe(plain);
    }
  });

  it('name the same campaign from the send log as the CTA carried', () => {
    for (const trade of ['Electrical contractor', 'Plumbing', 'HVAC', 'Carpentry', 'Welding', null]) {
      for (const step of [1, 2, 3] as const) {
        const t = tradeOf(trade);
        expect(campaignOfSend(templateFor(step, t), trade)).toBe(campaignFor(step, t));
        expect(new URL(ctaUrl('https://scopeiron.ca', step, t, 'a')).searchParams.get('utm_campaign')).toBe(campaignFor(step, t));
      }
    }
    expect(variantTag('b')).toBe('subject-b');
  });
});
