// Deterministic assistant answers: the signed-in failures were "assistant is
// busy" on records/pricing questions and answers to the wrong (earlier)
// question. These must now be answered from the tools with no provider.
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { deterministicAnswer, detectRecordsIntent } from '@/lib/assistant-deterministic';
import { sanitizeHistory, FAILED_ANSWER_PLACEHOLDER, type AssistantToolContext } from '@/lib/assistant';
import { fakeSupabase } from './helpers/fake-supabase';

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const ctxFor = (role: AssistantToolContext['role'], tables: Record<string, unknown[]> = {}, province = 'SK') =>
  ({ supabase: fakeSupabase({ material_price_book: [], ...tables }) as never, role, companyId: COMPANY_ID, province }) satisfies AssistantToolContext;

beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));

describe('records intent', () => {
  it('matches draft estimates, not advice questions', () => {
    expect(detectRecordsIntent('Which of our estimates are still in draft?', 'owner')).toEqual({ module: 'estimates', label: 'Estimates', status: 'Draft' });
    expect(detectRecordsIntent('How do I write a good estimate?', 'owner')).toBeNull();
    expect(detectRecordsIntent('What is a change order?', 'owner')).toBeNull();
    expect(detectRecordsIntent('List our open invoices', 'owner')?.module).toBe('invoices');
  });
});

describe('deterministicAnswer', () => {
  it('lists draft estimates from records, no provider', async () => {
    const tc = ctxFor('owner', {
      estimates: [
        { title: 'Muse calculator proof test', status: 'Draft', total_amount: 11749.65, client_name: 'Acme', created_at: '2026-12-19' },
        { title: 'Won job', status: 'Won', total_amount: 500, created_at: '2026-12-18' },
      ],
    });
    const out = await deterministicAnswer(tc, 'Which of our estimates are still in draft?');
    expect(out).toContain('**1**');
    expect(out).toContain('Muse calculator proof test');
    expect(out).not.toContain('Won job');
    expect(out).not.toMatch(/busy/i);
  });

  it('says none plainly when there are no matching records', async () => {
    const out = await deterministicAnswer(ctxFor('owner', { estimates: [] }), 'Which of our estimates are still in draft?');
    expect(out).toMatch(/no estimates with status/i);
  });

  it('prices a 200 A service upgrade in Calgary from the cost book', async () => {
    const out = await deterministicAnswer(ctxFor('owner'), 'Price a 200 A service upgrade in Calgary');
    expect(out).toContain('200 A');
    expect(out).toContain('Calgary');
    expect(out).toMatch(/\$\d/);
    expect(out).toMatch(/not a quote/i);
    expect(out).not.toMatch(/busy/i);
  });

  it('runs the voltage-drop calculator for a 60 A subpanel 40 m away', async () => {
    const out = await deterministicAnswer(ctxFor('owner'), 'What size copper for a 60 A subpanel 40 m away?');
    expect(out).toMatch(/smallest size/i);
    expect(out).toMatch(/AWG|kcmil/);
    expect(out).toMatch(/ampacity/i);
    // Headline, detail and takeoff must all describe the same conductor:
    // the signed-in failure headlined 4 AWG over 12 AWG detail/takeoff.
    expect(out).toContain('Smallest size that keeps voltage drop within the limit: 4 AWG');
    expect(out).toContain('Size checked: **4 AWG**');
    expect(out).toContain('Within the voltage drop limits: **Pass**');
    expect(out).not.toContain('12 AWG');
    expect(out).not.toContain('Fail');
  });

  it('answers labour rates deterministically', async () => {
    const out = await deterministicAnswer(ctxFor('owner', {}, 'AB'), 'Burdened cost and charge-out rate for a journeyperson electrician');
    expect(out).toMatch(/charge-out/i);
    expect(out).toMatch(/\$\d/);
  });

  it('returns null for general questions so the provider handles them', async () => {
    expect(await deterministicAnswer(ctxFor('owner'), 'What is the minimum working clearance in front of a 600 V MCC?')).toBeNull();
    expect(await deterministicAnswer(ctxFor('owner'), 'How do I structure a proposal?')).toBeNull();
  });

  it('crew cannot get pricing through the deterministic path', async () => {
    expect(await deterministicAnswer(ctxFor('electrician'), 'Price a 200 A service upgrade in Calgary')).toBeNull();
  });
});

describe('sanitizeHistory', () => {
  it('drops failed placeholders and busy errors, merges same-role, starts on user', () => {
    const out = sanitizeHistory([
      { role: 'assistant', content: 'stale' },
      { role: 'user', content: 'Which of our estimates are still in draft?' },
      { role: 'assistant', content: FAILED_ANSWER_PLACEHOLDER },
      { role: 'user', content: 'Price a 200 A service upgrade in Calgary' },
      { role: 'assistant', content: 'The assistant is busy right now. Try again in a minute.' },
      { role: 'user', content: 'hello?' },
    ]);
    expect(out).toEqual([
      { role: 'user', content: 'Which of our estimates are still in draft?\n\nPrice a 200 A service upgrade in Calgary\n\nhello?' },
    ]);
  });
});

describe('deterministic hardening', () => {
  it('answers Ontario labour rates when Ontario is asked, from a Saskatchewan company', async () => {
    const out = await deterministicAnswer(ctxFor('owner', {}, 'SK'), 'Burdened cost and charge-out rate for a journeyperson electrician in Ontario');
    expect(out).toContain('Ontario (ON');
    expect(out).not.toContain('Saskatchewan');
  });

  it('does not price a service size with no exact-size loadcentre', async () => {
    expect(await deterministicAnswer(ctxFor('owner'), 'Price a 400 A service upgrade in Calgary')).toBeNull();
  });

  it('does not assume 120/240 V for a 347 V or unspecified three-phase run', async () => {
    expect(await deterministicAnswer(ctxFor('owner'), 'What size copper for a 60 A feeder 40 m away at 347 V?')).toBeNull();
    expect(await deterministicAnswer(ctxFor('owner'), 'What size copper for a 60 A three-phase feeder 40 m away?')).toBeNull();
    const ok = await deterministicAnswer(ctxFor('owner'), 'What size copper for a 60 A feeder 40 m away at 600 V?');
    expect(ok).toContain('600 V three-phase');
  });

  it('long assistant answers do not poison the next request', async () => {
    const { ChatRequest } = await import('@/lib/assistant');
    const long = 'x'.repeat(12_000);
    const parsed = ChatRequest.safeParse({ messages: [
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: long },
      { role: 'user', content: 'and then?' },
    ] });
    expect(parsed.success).toBe(true);
    const clean = sanitizeHistory(parsed.success ? parsed.data.messages : []);
    expect(clean[1].content.length).toBeLessThanOrEqual(8_000);
    // User turns stay capped.
    expect(ChatRequest.safeParse({ messages: [{ role: 'user', content: 'x'.repeat(8_001) }] }).success).toBe(false);
  });
});
