import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), signUp: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.rpc }),
  createSupabaseServerClient: async () => ({ auth: { signUp: mocks.signUp } }),
}));

import { POST } from '@/app/api/auth/signup/route';

const body = { companyName: 'Alpha Electric', email: 'OWNER@ALPHA.CA', password: 'password123' };
const request = () => new Request('https://app.example.ca/api/auth/signup', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' }, body: JSON.stringify(body) });

describe('signup route', () => {
  beforeEach(() => { mocks.rpc.mockReset(); mocks.signUp.mockReset(); vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://app.example.ca'); });

  it('rate limits with hashed keys and normalises email', async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    mocks.signUp.mockResolvedValue({ data: { session: { access_token: 'x' } }, error: null });
    const res = await POST(request());
    expect(res.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
    expect(mocks.rpc.mock.calls[0][1]).toMatchObject({ p_limit: 10, p_window_seconds: 3600 });
    expect(mocks.rpc.mock.calls[1][1]).toMatchObject({ p_limit: 5, p_window_seconds: 3600 });
    expect(mocks.rpc.mock.calls[0][1].p_key).toMatch(/^signup:ip:[a-f0-9]{32}$/);
    expect(mocks.rpc.mock.calls[1][1].p_key).toMatch(/^signup:email:[a-f0-9]{32}$/);
    expect(mocks.signUp.mock.calls[0][0].email).toBe('owner@alpha.ca');
    expect(await res.json()).toMatchObject({ needsConfirmation: false, redirectTo: '/onboarding' });
  });

  it('blocks an exhausted IP before signup', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: false, error: null });
    const res = await POST(request());
    expect(res.status).toBe(429);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.signUp).not.toHaveBeenCalled();
  });

  it('uses confirmation flow without a session', async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    mocks.signUp.mockResolvedValue({ data: { session: null }, error: null });
    const res = await POST(request());
    expect(await res.json()).toMatchObject({ needsConfirmation: true, redirectTo: '/login' });
  });

  it('does not leak provider errors', async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    mocks.signUp.mockResolvedValue({ data: { session: null }, error: { message: 'SECRET provider failure' } });
    const res = await POST(request());
    const json = await res.json();
    expect(res.status).toBe(400);
    expect(json.error).toBe('Could not create your account.');
    expect(JSON.stringify(json)).not.toContain('SECRET');
  });
});
