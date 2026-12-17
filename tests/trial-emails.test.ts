import { describe, expect, it } from 'vitest';
import { isPublicPath } from '@/middleware';
import type { Milestone } from '@/lib/first-win';
import { TRIAL_STEPS, dueStep, renderTrialEmail, unsubscribeToken, unsubscribeUrl, verifyUnsubscribeToken } from '@/lib/trial-emails';

const DAY = 86_400_000;
const created = new Date('2026-11-01T18:00:00Z');
const trialEnd = new Date(created.getTime() + 7 * DAY);
const at = (days: number) => new Date(created.getTime() + days * DAY + 60_000);

const none = new Set<Milestone>();
const did = (...m: Milestone[]) => new Set<Milestone>(m);

describe('trial email schedule', () => {
  it('sends the welcome email on day 0, once', () => {
    expect(dueStep(created, trialEnd, new Set(), none, at(0))?.id).toBe('welcome');
    expect(dueStep(created, trialEnd, new Set(['welcome']), none, at(0))).toBeNull();
  });

  it('asks for the next step only, and only once', () => {
    expect(dueStep(created, trialEnd, new Set(['welcome']), did('quote'), at(1))?.id).toBe('send-proposal');
    // Still not sent: no second nudge, and no talk of billing a job that was never quoted
    for (const day of [2, 3, 4, 5]) expect(dueStep(created, trialEnd, new Set(['welcome', 'send-proposal']), did('quote'), at(day)), `day ${day}`).toBeNull();
  });

  it('moves on when they do, and never asks for what is done', () => {
    const sent = new Set(['welcome']);
    expect(dueStep(created, trialEnd, sent, did('sent'), at(2))).toBeNull(); // too soon for the next one
    expect(dueStep(created, trialEnd, sent, did('sent'), at(3))?.id).toBe('change-order');
    expect(dueStep(created, trialEnd, sent, did('sent', 'change'), at(4))?.id).toBe('progress-bill');
    expect(dueStep(created, trialEnd, sent, did('sent', 'change', 'billed'), at(5))?.id).toBe('margin');
    expect(dueStep(created, trialEnd, sent, did('sent', 'change', 'billed', 'costed'), at(5))).toBeNull();
  });

  it('always gives notice before the trial ends', () => {
    expect(dueStep(created, trialEnd, new Set(), none, at(6))?.id).toBe('ending');
    expect(dueStep(created, trialEnd, new Set(), did('sent', 'change', 'billed', 'costed'), at(6))?.id).toBe('ending');
    expect(dueStep(created, trialEnd, new Set(['ending']), none, at(6))).toBeNull();
  });

  it('sends nothing after the trial ends', () => {
    for (const day of [7, 10]) expect(dueStep(created, trialEnd, new Set(), none, at(day))).toBeNull();
    expect(dueStep(created, new Date(created.getTime() + 3 * DAY), new Set(), none, at(5))).toBeNull();
  });

  it('lists steps in day order, so every step gets its turn', () => {
    const days = TRIAL_STEPS.map((s) => s.day);
    expect(days).toEqual([...days].sort((a, b) => a - b));
  });

  it('has unique ids and all steps within the 7-day trial', () => {
    expect(new Set(TRIAL_STEPS.map((s) => s.id)).size).toBe(TRIAL_STEPS.length);
    for (const step of TRIAL_STEPS) {
      expect(step.day).toBeGreaterThanOrEqual(0);
      expect(step.day).toBeLessThan(7);
    }
  });
});

describe('unsubscribe links', () => {
  it('verify only for the same address and secret', () => {
    const t = unsubscribeToken('Owner@Alpha.ca', 's3cret');
    expect(verifyUnsubscribeToken('owner@alpha.ca', t, 's3cret')).toBe(true);
    expect(verifyUnsubscribeToken('someone@else.ca', t, 's3cret')).toBe(false);
    expect(verifyUnsubscribeToken('owner@alpha.ca', t, 'other')).toBe(false);
    expect(verifyUnsubscribeToken('owner@alpha.ca', 'short', 's3cret')).toBe(false);
  });

  it('builds a link to the unsubscribe route', () => {
    expect(unsubscribeUrl('https://app.example.ca', 'a+b@c.ca', 'k')).toMatch(/^https:\/\/app\.example\.ca\/api\/email\/unsubscribe\?e=a%2Bb%40c\.ca&t=[A-Za-z0-9_-]{43}$/);
  });

  it('the job and unsubscribe routes are reachable without signing in', () => {
    expect(isPublicPath('/api/cron/trial-emails')).toBe(true);
    expect(isPublicPath('/api/email/unsubscribe')).toBe(true);
    expect(isPublicPath('/api/email/send')).toBe(false);
  });
});

describe('rendered email', () => {
  const email = renderTrialEmail({
    step: TRIAL_STEPS[0],
    name: 'Alex',
    company: 'Alpha <Electric> & Sons',
    siteUrl: 'https://app.example.ca',
    unsubscribeUrl: 'https://app.example.ca/api/email/unsubscribe?e=x&t=y',
    sender: { business: 'ScopeIron Inc.', address: 'PO Box 123, Regina SK S4P 0A1' },
  });

  it('fills in the name and company', () => {
    expect(email.text).toContain('Hi Alex,');
    expect(email.text).toContain('Alpha <Electric> & Sons has 7 days');
  });

  it('includes the business, mailing address and unsubscribe link (CASL)', () => {
    for (const body of [email.text, email.html]) {
      expect(body).toContain('ScopeIron Inc.');
      expect(body).toContain('PO Box 123, Regina SK S4P 0A1');
      expect(body).toContain('/api/email/unsubscribe?e=x');
    }
  });

  it('escapes HTML from company names', () => {
    expect(email.html).toContain('Alpha &lt;Electric&gt; &amp; Sons');
    expect(email.html).not.toContain('<Electric>');
  });
});
