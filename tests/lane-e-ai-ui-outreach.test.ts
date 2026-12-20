// Lane E: AI/UI/outreach readiness guards. The personal email must never be
// published, privacy must name every subprocessor the code actually uses,
// pricing wording stays $299 CAD / 7-day / no card / no tax added, the
// assistant fails soft, and the outreach seed reports blockers without
// sending anything.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PrivacyPage from '@/app/legal/privacy/page';
import TermsPage from '@/app/legal/terms/page';
import { runSeedTest } from '@/lib/outreach';

const read = (p: string) => readFileSync(p, 'utf8');

afterEach(() => vi.unstubAllEnvs());

describe('legal pages', () => {
  it('terms publish only the support address, with the real price wording', () => {
    const html = renderToStaticMarkup(createElement(TermsPage));
    expect(html).toContain('support@scopeiron.ca');
    expect(html).not.toMatch(/gmail\.com/i);
    expect(html).toContain('$299 CAD a month');
    expect(html).toContain('7-day free trial');
    expect(html).toContain('no credit card');
    expect(html).toContain('do not currently add GST, PST');
    expect(html).not.toContain('plus tax');
  });

  it('privacy names every subprocessor and is not a preliminary notice', () => {
    vi.stubEnv('SUPPORT_EMAIL', '');
    vi.stubEnv('EMAIL_REPLY_TO', '');
    const html = renderToStaticMarkup(createElement(PrivacyPage));
    for (const name of ['Cloudflare', 'Vercel', 'Supabase', 'Stripe', 'Brevo', 'Google Gemini', 'Groq', 'Sentry', 'n8n']) {
      expect(html, name).toContain(name);
    }
    expect(html).not.toMatch(/preliminary/i);
    expect(html).not.toMatch(/gmail\.com/i);
    // Falls back to the public support address even with no env configured.
    expect(html).toContain('support@scopeiron.ca');
    // AI data flow is stated, including the in-app deterministic path.
    expect(html).toContain('answered directly by the');
  });

  it('no public page or template publishes a personal email', () => {
    for (const p of [
      'app/legal/terms/page.tsx',
      'app/legal/privacy/page.tsx',
      'app/welcome/page.tsx',
      'app/pricing/pricing-view.tsx',
      'outreach/templates/step-1-intro.html',
      'outreach/templates/step-1-intro.txt',
      'outreach/templates/step-2-followup.html',
      'outreach/templates/step-2-followup.txt',
    ]) {
      expect(read(p), p).not.toMatch(/gmail\.com/i);
    }
  });
});

describe('assistant reliability and transparency', () => {
  it('a deterministic failure falls through to providers instead of 500ing', () => {
    const route = read('app/api/assistant/route.ts');
    expect(route).toContain('falling through to providers');
    // No duplicate answer after text was sent or the user pressed Stop.
    expect(route).toContain("outcome === 'failed-after-text' || request.signal.aborted");
  });

  it('the chat page names the AI providers and is screen-reader labelled', () => {
    const chat = read('app/(app)/assistant/assistant-chat.tsx');
    expect(chat).toContain('Google Gemini');
    expect(chat).toContain('Groq');
    expect(chat).toContain('/legal/privacy');
    expect(chat).toContain('role="log"');
    expect(chat).toContain('role="alert"');
    expect(chat).toContain('aria-describedby="assistant-disclaimer"');
  });
});

describe('outreach seed readiness (sends nothing)', () => {
  const admin = {
    from: () => ({
      select: () => ({
        ilike: () => ({ eq: () => ({ limit: async () => ({ data: [], error: null }) }) }),
        eq: () => ({ limit: async () => ({ data: [], error: null }) }),
      }),
    }),
  } as never;

  it('dry run reports every blocker and would-send only to our own inboxes', async () => {
    vi.stubEnv('OUTREACH_ENABLED', '');
    vi.stubEnv('BREVO_API_KEY', '');
    vi.stubEnv('BUSINESS_MAILING_ADDRESS', '1 Test Way, Moose Jaw, SK');
    vi.stubEnv('UNSUBSCRIBE_SECRET', 'test-secret');
    const seed = await runSeedTest(admin, { dryRun: true });
    expect(seed.dryRun).toBe(true);
    expect(seed.templateReady).toBe(true);
    expect(seed.unsubscribeConfigured).toBe(true);
    expect(seed.blockers).toContain('OUTREACH_ENABLED is not set to true');
    expect(seed.blockers).toContain('BREVO_API_KEY is not set');
    expect(seed.results.map((r) => r.email)).toEqual(['support@scopeiron.ca', 'hello@scopeiron.ca']);
    expect(seed.results.every((r) => r.outcome === 'would send')).toBe(true);
  });

  it('a real seed still refuses while OUTREACH_ENABLED is off', async () => {
    vi.stubEnv('OUTREACH_ENABLED', '');
    vi.stubEnv('BUSINESS_MAILING_ADDRESS', '1 Test Way, Moose Jaw, SK');
    vi.stubEnv('UNSUBSCRIBE_SECRET', 'test-secret');
    const seed = await runSeedTest(admin, { dryRun: false });
    expect(seed.reason).toContain('OUTREACH_ENABLED');
    expect(seed.results).toEqual([]);
  });

  it('the intro template makes no credential claim the landing contradicts', () => {
    for (const p of ['outreach/templates/step-1-intro.html', 'outreach/templates/step-1-intro.txt']) {
      const body = read(p);
      expect(body, p).not.toMatch(/apprentice/i);
      expect(body, p).toContain('{{BUSINESS_ADDRESS}}');
      expect(body, p).toContain('{{UNSUBSCRIBE_URL}}');
    }
  });
});

describe('end-to-end unison script', () => {
  it('covers the full chain and keeps outreach read-only', () => {
    const doc = read('docs/end-to-end-unison-test.md');
    for (const phrase of [
      'Calculator → estimate → proposal',
      'change order',
      'Progress draw',
      'Job costing',
      'timecard',
      'LOTO',
      'AI assistant',
      'sending_enabled',
      'support@scopeiron.ca',
    ]) {
      expect(doc, phrase).toContain(phrase);
    }
  });
});
