import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ ctx: null as unknown, rpcCalls: [] as { name: string; args: Record<string, unknown> }[] }));
vi.mock('@/lib/api', () => ({
  requireApi: async () => mocks.ctx,
  jsonError: (status: number, error: string) => Response.json({ error }, { status }),
  dbError: (_error: unknown, action: string) => Response.json({ error: `Could not complete ${action}.` }, { status: 500 }),
}));

import { DELETE, GET, POST } from '@/app/api/proposals/[id]/share/route';

const ID = '11111111-1111-4111-8111-111111111111';
const HEADER = { id: ID };
const ctx = (tables: Record<string, Record<string, unknown>[]>) => {
  const supabase = fakeSupabase(tables, {
    rpc: (name, args) => {
      mocks.rpcCalls.push({ name, args });
      return { data: name.startsWith('create_') ? '2027-01-01T00:00:00Z' : 1, error: null };
    },
  });
  mocks.ctx = { supabase };
  return supabase;
};
const props = { params: Promise.resolve({ id: ID }) };

beforeEach(() => {
  mocks.ctx = null;
  mocks.rpcCalls = [];
});

describe('proposal share route chooses the canonical or legacy UUID target', () => {
  it('creates and revokes a link for proposal_headers', async () => {
    const supabase = ctx({ proposal_headers: [HEADER], proposal_shares: [] });
    const created = await POST(new Request('https://app.test/api/proposals/x/share', { method: 'POST' }), props);
    expect(created.status).toBe(201);
    expect(mocks.rpcCalls[0]).toMatchObject({ name: 'create_proposal_header_share', args: { p_proposal: ID } });
    expect(new URL((await created.json()).data.url).pathname).toMatch(/^\/portal\/[A-Za-z0-9_-]{43}$/);

    const revoked = await DELETE(new Request('https://app.test/api/proposals/x/share', { method: 'DELETE' }), props);
    expect(revoked.status).toBe(200);
    expect(mocks.rpcCalls[1]).toEqual({ name: 'revoke_proposal_header_share', args: { p_proposal: ID } });
    expect(supabase.log.some((call) => call.table === 'proposal_headers')).toBe(true);
  });

  it('keeps using the legacy proposal RPCs when no canonical header exists', async () => {
    ctx({ proposals: [{ id: ID }] });
    const response = await POST(new Request('https://app.test/api/proposals/x/share', { method: 'POST' }), props);
    expect(response.status).toBe(201);
    expect(mocks.rpcCalls).toEqual([
      expect.objectContaining({ name: 'create_proposal_share', args: expect.objectContaining({ p_proposal: ID }) }),
    ]);

    const responseDelete = await DELETE(new Request('https://app.test/api/proposals/x/share', { method: 'DELETE' }), props);
    expect(responseDelete.status).toBe(200);
    expect(mocks.rpcCalls[1]).toEqual({ name: 'revoke_proposal_share', args: { p_proposal: ID } });
  });

  it('reads link state from the matching canonical key', async () => {
    const supabase = ctx({
      proposal_headers: [HEADER],
      proposal_shares: [{
        proposal_header_id: ID,
        created_at: '2026-12-01T00:00:00Z',
        expires_at: '2027-01-01T00:00:00Z',
        revoked_at: null,
        first_viewed_at: null,
        decided_at: null,
        decision: null,
        signer_name: null,
        decline_reason: null,
      }],
    });
    const response = await GET(new Request('https://app.test/api/proposals/x/share'), props);
    expect(response.status).toBe(200);
    expect((await response.json()).data.status).toBe('live');
    expect(supabase.log.find((call) => call.table === 'proposal_shares')?.filters).toEqual([['eq', 'proposal_header_id', ID]]);
  });
});
