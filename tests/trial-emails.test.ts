import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isPublicPath } from '@/middleware';
import { TRIAL_STEPS, dueStep, renderTrialEmail, unsubscribeToken, unsubscribeUrl, verifyUnsubscribeToken, type Made, type RenderInput, type TrialStep } from '@/lib/trial-emails';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const created = new Date('2026-11-01T18:00:00Z');
const trialEnd = new Date(created.getTime() + 7 * DAY);
const after = (hours: number) => new Date(created.getTime() + hours * HOUR);
const before = (end: Date, hours: number) => new Date(end.getTime() - hours * HOUR);
const due = (now: Date, sent: string[] = [], end = trialEnd) => dueStep(created, end, new Set(sent), now)?.id ?? null;

describe('trial email schedule', () => {
  it('day 0: the welcome, once, in the first 24 hours', () => {
    expect(due(created)).toBe('welcome');
    expect(due(after(23.9))).toBe('welcome');
    expect(due(after(24))).toBeNull();
    expect(due(after(5), ['welcome'])).toBeNull();
    // The server's clock a moment behind the database's
    expect(due(new Date(created.getTime() - 500))).toBe('welcome');
  });

  it('day 2: the check-in, from 48 to 96 hours after signup', () => {
    for (const [hours, want] of [[47.9, null], [48, 'check-in'], [95.9, 'check-in'], [96, null]] as const) expect(due(after(hours), ['welcome']), `${hours} h`).toBe(want);
    expect(due(after(60), ['welcome', 'check-in'])).toBeNull();
  });

  it('day 5: the reminder, when 48 to 30 hours are left', () => {
    for (const [left, want] of [[48.1, null], [48, 'ending'], [30, 'ending'], [29.9, null], [24.1, null]] as const) expect(due(before(trialEnd, left), ['welcome']), `${left} h left`).toBe(want);
    expect(due(before(trialEnd, 40), ['ending'])).toBeNull();
  });

  it('day 7: the last day, from 24 hours left until the end, and nothing after it', () => {
    for (const [left, want] of [[24, 'last-day'], [0.1, 'last-day'], [0, null], [-1, null], [-72, null]] as const) expect(due(before(trialEnd, left), ['welcome', 'ending']), `${left} h left`).toBe(want);
    expect(due(before(trialEnd, 12), ['last-day'])).toBeNull();
    // Missed the reminder altogether: only the last-day email, never both
    expect(due(before(trialEnd, 12))).toBe('last-day');
  });

  it('follows the real end of a changed trial, not the days since signup', () => {
    const extended = new Date(created.getTime() + 21 * DAY);
    for (const day of [5, 5.5, 6, 6.9, 7, 10]) expect(due(after(day * 24), ['welcome'], extended), `day ${day}`).toBeNull();
    expect(due(before(extended, 40), ['welcome'], extended)).toBe('ending');
    expect(due(before(extended, 20), ['welcome', 'ending'], extended)).toBe('last-day');
    // Cut to 3 days: the reminder replaces the check-in
    const short = new Date(created.getTime() + 3 * DAY);
    expect(due(after(36), ['welcome'], short)).toBe('ending');
    expect(due(after(50), ['welcome', 'ending'], short)).toBe('last-day');
    expect(due(after(73), [], short)).toBeNull();
    // Cut to a few hours on day 0: no "7 days free"
    expect(due(after(1), [], after(10))).toBe('last-day');
  });

  it('a date that cannot be read sends nothing', () => {
    expect(dueStep(created, new Date('nope'), new Set(), after(1))).toBeNull();
    expect(dueStep(new Date('nope'), trialEnd, new Set(), after(60))).toBeNull();
  });

  it('companies already part-way through the old sequence are not told twice', () => {
    for (const old of ['estimating', 'field', 'send-proposal', 'change-order', 'progress-bill', 'margin']) expect(due(after(60), ['welcome', old]), old).toBeNull();
    // "Your trial ends tomorrow" went out under the same name as the new reminder: only the last day is left
    expect(due(before(trialEnd, 35), ['welcome', 'send-proposal', 'ending'])).toBeNull();
    expect(due(before(trialEnd, 20), ['welcome', 'send-proposal', 'ending'])).toBe('last-day');
  });

  it('on the real schedule, a signup at any time of day gets each email once, in its window', () => {
    const { crons } = JSON.parse(readFileSync('vercel.json', 'utf8')) as { crons: { path: string; schedule: string }[] };
    // The daily job calls the route too
    const hours = crons.filter((c) => ['/api/cron/trial-emails', '/api/cron/daily'].includes(c.path)).map((c) => Number(c.schedule.split(' ')[1])).sort((a, b) => a - b);
    expect(hours).toEqual([0, 1, 2, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
    expect(crons.filter((c) => c.path === '/api/cron/trial-emails')).toHaveLength(12);

    const midnight = Date.parse('2026-11-02T00:00:00Z');
    for (let signup = 0; signup < DAY; signup += 30 * 60_000) {
      // The free plan runs a job at any minute of its hour, and not the same one every day
      for (const minute of [() => 0, () => 59, (day: number, h: number) => (h === 2 ? 0 : h === 14 ? 59 : (day * 17 + h) % 60)]) {
        const start = new Date(midnight + signup);
        const end = new Date(start.getTime() + 7 * DAY);
        const sent = new Map<string, number>();
        for (let day = 0; day < 10; day++) {
          for (const h of hours) {
            const now = new Date(midnight + day * DAY + h * HOUR + minute(day, h) * 60_000);
            if (now < start) continue;
            const step = dueStep(start, end, new Set(sent.keys()), now);
            if (step) sent.set(step.id, now.getTime());
          }
        }
        const label = `signup ${start.toISOString()}`;
        expect([...sent.keys()], label).toEqual(['welcome', 'check-in', 'ending', 'last-day']);
        const age = (id: string) => (sent.get(id)! - start.getTime()) / HOUR;
        const left = (id: string) => (end.getTime() - sent.get(id)!) / HOUR;
        expect(age('welcome'), label).toBeLessThan(13);
        expect(age('check-in'), label).toBeLessThan(61);
        expect(left('ending'), label).toBeGreaterThan(35);
        expect(left('last-day'), label).toBeGreaterThan(11);
        // Never two in one sitting
        expect(sent.get('last-day')! - sent.get('ending')!, label).toBeGreaterThan(11 * HOUR);
      }
    }
  });

  it('has the four steps, in order', () => {
    expect(TRIAL_STEPS.map((s) => s.id)).toEqual(['welcome', 'check-in', 'ending', 'last-day']);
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

const SAMPLE: Omit<RenderInput, 'step'> = {
  name: 'Alex',
  company: 'Alpha <Electric> & Sons',
  province: 'SK',
  trialEndsAt: new Date('2026-11-08T18:00:00Z'),
  siteUrl: 'https://app.example.ca',
  unsubscribeUrl: 'https://app.example.ca/api/email/unsubscribe?e=x&t=y',
  sender: { business: 'ScopeIron Inc.', address: 'PO Box 123, Regina SK S4P 0A1' },
};
const render = (id: TrialStep['id'], over: Partial<RenderInput> = {}) => renderTrialEmail({ ...SAMPLE, step: TRIAL_STEPS.find((s) => s.id === id)!, ...over });

describe('rendered email', () => {
  const email = render('welcome');

  it('fills in the name and company', () => {
    expect(email.text).toContain('Hi Alex,');
    expect(email.text).toContain('Alpha <Electric> & Sons has 7 days');
  });

  it('includes the business, mailing address and unsubscribe link (CASL), in every one', () => {
    for (const { id } of TRIAL_STEPS) {
      const { text, html } = render(id);
      for (const body of [text, html]) {
        expect(body, id).toContain('ScopeIron Inc.');
        expect(body, id).toContain('PO Box 123, Regina SK S4P 0A1');
        expect(body, id).toContain('/api/email/unsubscribe?e=x');
        expect(body, id).toContain('support@scopeiron.ca');
      }
    }
  });

  it('escapes HTML from company names', () => {
    expect(email.html).toContain('Alpha &lt;Electric&gt; &amp; Sons');
    expect(email.html).not.toContain('<Electric>');
  });

  it('looks typed: signed by Kyle, one plain link written out, no banner, button, picture or table', () => {
    for (const { id, path } of TRIAL_STEPS) {
      const { text, html } = render(id);
      const url = `https://app.example.ca${path}`;
      expect(text, id).toMatch(/\n\nKyle\n\n/);
      expect(text.split(url), id).toHaveLength(2);
      expect(html, id).toContain(`<a href="${url}">${url}</a>`);
      expect(html, id).not.toMatch(/<table|<img|<h1|<button|background|border|padding/i);
      // Nothing left unfilled
      expect(`${text}${html}`, id).not.toMatch(/\{|\}|undefined|null|Invalid Date/);
    }
  });

  it('writes the end of the trial in the company\u2019s own time', () => {
    expect(render('ending').subject).toBe('Your free trial ends Sunday');
    expect(render('ending').text).toContain("free trial ends Sunday, November 8 at 12:00 p.m. CST.");
    expect(render('last-day', { province: 'ON' }).text).toContain('Your free trial ends Sunday, November 8 at 1:00 p.m. EST.');
    // Still Saturday night in Ontario
    expect(render('ending', { province: 'ON', trialEndsAt: new Date('2026-11-08T04:30:00Z') }).subject).toBe('Your free trial ends Saturday');
  });

  it('day 5 lists what they made, asks for a price list if nothing, and says neither if it is not known', () => {
    const made = (over: Partial<Made>) => render('ending', { made: { estimates: 0, proposals: 0, clients: 0, projects: 0, ...over } }).text;
    expect(made({ estimates: 3, proposals: 1, clients: 2 })).toContain("So far you've made: 3 estimates, 1 proposal, 2 clients.\n");
    expect(made({ projects: 1 })).toContain("So far you've made: 1 project.\n");
    expect(made({})).toContain("If you haven't had time to set it up, reply with your price list and we'll build your first estimate and cost book for you.");
    const unknown = render('ending', { made: null }).text;
    expect(unknown).not.toMatch(/So far|haven't made/);
    expect(unknown).toContain('CST.\n\nNothing gets deleted.');
  });

  it('a name cannot smuggle in a link, a placeholder or a replacement pattern', () => {
    const { text, html } = render('welcome', { name: '{link} $&', company: '{ends} {name}' });
    expect(text).toContain('Hi {link} $&,');
    expect(text).toContain('{ends} {name} has 7 days free');
    expect(html.match(/<a /g)).toHaveLength(3);
  });
});
