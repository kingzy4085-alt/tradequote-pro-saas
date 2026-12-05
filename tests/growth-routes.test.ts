import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({
  admin: null as unknown,
  ctx: null as unknown,
  record: vi.fn(async (..._args: unknown[]) => ({ duplicate: false, id: 'event-id' })),
}));

vi.mock('@/lib/api', () => ({ readJson: async (request: Request) => request.json(), requireApi: async () => mocks.ctx }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin }));
vi.mock('@/lib/growth/ledger', () => ({
  recordGrowthOutreachReviewEvent: (...args: unknown[]) => mocks.record(...args),
  resolveNextLeadStage: (_current: string | undefined, candidate: string) => candidate,
}));

import { POST as pipeline } from '@/app/api/growth/pipeline/route';
import { POST as reply } from '@/app/api/growth/reply/route';

const consent = { recordedAt: new Date(Date.now() - 60_000).toISOString(), source: 'signup form', evidence: 'marketing checkbox' };
const lead = {
  id: 'lead-1',
  companyName: 'Prairie Power',
  contactName: 'Alex',
  email: 'alex@prairie.ca',
  trade: 'electrical',
  crewSize: 20,
  region: 'SK',
  source: 'seo_calculator',
  sourceReference: 'form:42',
  contactConsent: consent,
  stage: 'qualified',
  estimatedMonthlySpendUsd: 399,
};

function request(path: string, body: unknown) {
  return new NextRequest(`https://app.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('growth review routes', () => {
  beforeEach(() => {
    mocks.admin = fakeSupabase({ email_unsubscribes: [] });
    mocks.ctx = { supabase: {} };
    mocks.record.mockReset();
    mocks.record.mockResolvedValue({ duplicate: false, id: 'event-id' });
  });

  it('records consented leads for review without sending outreach', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const response = await pipeline(request('/api/growth/pipeline', { lead }));
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.sequence).toHaveLength(3);
      expect(body.webhook).toMatchObject({ dispatched: false, event: 'outreach_disabled' });
      expect(mocks.record).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ sourceReference: 'form:42', consent, status: 'pending_review' }),
      );
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('persists existing suppression and records the lead as suppressed', async () => {
    mocks.admin = fakeSupabase({ email_unsubscribes: [{ email: lead.email, scope: 'marketing' }] });
    const response = await pipeline(request('/api/growth/pipeline', { lead }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.sequence).toEqual([]);
    expect(mocks.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'suppressed' }),
    );
  });

  it('persists reply opt-outs and tracks them with reply provenance', async () => {
    const admin = fakeSupabase({ email_unsubscribes: [] });
    mocks.admin = admin;
    const response = await pipeline(request('/api/growth/pipeline', {
      lead,
      reply: { leadId: 'reply-lead', email: 'reply@prairie.ca', replyText: 'Please unsubscribe me' },
    }));

    expect(response.status).toBe(200);
    expect(admin.tables.email_unsubscribes).toContainEqual({ email: 'reply@prairie.ca', scope: 'marketing' });
    expect(mocks.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ source: 'reply', sourceReference: 'reply-lead', status: 'suppressed' }),
    );
  });

  it('requires source evidence for every submitted lead and fails closed on suppression lookup errors', async () => {
    const invalid = await pipeline(request('/api/growth/pipeline', { lead: { ...lead, sourceReference: '' } }));
    expect(invalid.status).toBe(400);
    expect(mocks.record).not.toHaveBeenCalled();

    mocks.admin = fakeSupabase({ email_unsubscribes: [] }, {
      failOn: ({ table, op }) => table === 'email_unsubscribes' && op === 'select' ? { message: 'unavailable' } : null,
    });
    const unavailable = await pipeline(request('/api/growth/pipeline', { lead }));
    expect(unavailable.status).toBe(503);
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it('requires a source lead for reply routing and persists unsubscribe replies', async () => {
    const missingLead = await reply(request('/api/growth/reply', { email: 'reply@prairie.ca', replyText: 'stop' }));
    expect(missingLead.status).toBe(400);
    expect(mocks.record).not.toHaveBeenCalled();

    const admin = fakeSupabase({ email_unsubscribes: [] });
    mocks.admin = admin;
    const response = await reply(request('/api/growth/reply', {
      leadId: 'reply-lead',
      email: 'reply@prairie.ca',
      replyText: 'Please stop emailing me',
    }));
    expect(response.status).toBe(200);
    expect(admin.tables.email_unsubscribes).toContainEqual({ email: 'reply@prairie.ca', scope: 'marketing' });
    expect(mocks.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ source: 'reply', sourceReference: 'reply-lead', status: 'suppressed' }),
    );
  });
});
