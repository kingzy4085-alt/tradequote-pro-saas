// Client-portal depth: signature structure, totals reconciliation before signing,
// client-safe error copy, contact links, and the page/API states a client can
// actually reach. Database rules live in tests/portal.test.ts; line pricing in
// tests/portal-lines.test.ts. Here the server file is mocked, as in portal-lines.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PortalDecision, newPortalToken, portalContacts, portalViewProblem, type PortalView } from '@/lib/portal';
import { isPortalSignature, parseSignaturePng } from '@/lib/portal-signature';

const mocks = vi.hoisted(() => ({
  view: null as PortalView | null,
  load: null as { status: string; view?: PortalView | null } | null,
  answer: { ok: true } as { ok: boolean; status?: number; error?: string },
}));
vi.mock('next/headers', () => ({ headers: () => new Headers() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/lib/portal-server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/portal-server')>();
  return {
    ...actual,
    portalIp: () => '203.0.113.9',
    loadPortal: async () => mocks.load ?? { status: 'ok', view: mocks.view },
    answerPortal: async () => mocks.answer,
  };
});

import PortalPage from '@/app/portal/[token]/page';
import DecisionForm from '@/app/portal/[token]/decision-form';
import { POST } from '@/app/api/portal/[token]/route';
import { portalClientRefusal } from '@/lib/portal-server';

// A real 600x160 PNG, as the signature canvas produces.
const REAL_SIG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAACgCAYAAADQOBKBAAABpElEQVR4nO3SwQkAMAwDsey/dDtEHrFBgtvgZgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACgyZMkSfUR5noISZK0jzDXQ0iSpH2EuR5CkiTtAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIASH5LNyJpnkfySAAAAAElFTkSuQmCC';

/** Builds a PNG data URL with the given IHDR size and chunk layout (CRCs are dummies; the parser walks lengths). */
function pngDataUrl(width: number, height: number, opts: { idat?: boolean; iend?: boolean; trailing?: number; ihdrFirst?: boolean } = {}): string {
  const chunk = (type: string, body: number[]) => {
    const bytes = [0, 0, 0, body.length, ...[...type].map((c) => c.charCodeAt(0)), ...body, 0, 0, 0, 0];
    return bytes;
  };
  const ihdr = chunk('IHDR', [(width >>> 24) & 255, (width >>> 16) & 255, (width >>> 8) & 255, width & 255, (height >>> 24) & 255, (height >>> 16) & 255, (height >>> 8) & 255, height & 255, 8, 6, 0, 0, 0]);
  const idat = chunk('IDAT', [120, 156, 1, 2, 3]);
  const iend = chunk('IEND', []);
  const parts = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (opts.ihdrFirst === false) parts.push(...idat, ...ihdr);
  else parts.push(...ihdr, ...(opts.idat === false ? [] : idat));
  if (opts.iend !== false) parts.push(...iend);
  for (let i = 0; i < (opts.trailing ?? 0); i++) parts.push(0);
  return `data:image/png;base64,${Buffer.from(parts).toString('base64')}`;
}

const openView = (over: Partial<PortalView> = {}): PortalView => ({
  state: 'open',
  company: { name: 'Alpha Electric', phone: '306-555-0100', email: 'office@alpha.example.ca' },
  proposal: { title: 'Panel job', client_name: 'Cargill', client_address: null, scope_of_work: 'Replace MCC', terms: null, total_amount: 105, valid_until: '2026-12-31', created_on: '2026-12-20' },
  lines: [{ description: 'Panel', quantity: 1.5, unit: 'ea', amount: 100 }],
  totals: { subtotal: 100, tax_percentage: 5, tax: 5, total: 105 },
  ...over,
});

const render = async (view: PortalView | null, token = newPortalToken()) => {
  mocks.view = view;
  mocks.load = null;
  return renderToStaticMarkup(await PortalPage({ params: Promise.resolve({ token }) }));
};

describe('portal signature structure', () => {
  it('accepts a real canvas PNG and reports its size', () => {
    expect(parseSignaturePng(REAL_SIG)).toMatchObject({ width: 600, height: 160 });
    expect(isPortalSignature(pngDataUrl(232, 160))).toBe(true); // narrow phone, dpr 1
    expect(isPortalSignature(pngDataUrl(2208, 480))).toBe(true); // desktop column, dpr 3
  });

  it('refuses the empty, tiny and fake signatures the old prefix regex allowed', () => {
    for (const bad of [
      'data:image/png;base64,iVBORw0KGgo=', // PNG magic only, no image
      'data:image/png;base64,AAAA',
      pngDataUrl(1, 1),
      pngDataUrl(119, 160),
      pngDataUrl(600, 59),
      pngDataUrl(5000, 160),
      pngDataUrl(600, 2000),
      pngDataUrl(600, 160, { idat: false }),
      pngDataUrl(600, 160, { iend: false }),
      pngDataUrl(600, 160, { trailing: 4 }), // something riding after IEND
      pngDataUrl(600, 160, { ihdrFirst: false }),
      REAL_SIG.slice(0, -3), // truncated / non-canonical base64
      `data:image/png;base64,${'A'.repeat(300_004)}`,
      'data:text/html;base64,PHNjcmlwdD4=',
      '',
      null,
      42,
    ]) {
      expect(isPortalSignature(bad), String(bad).slice(0, 60)).toBe(false);
    }
  });

  it('the decision schema uses it, and declining still needs no signature', () => {
    expect(PortalDecision.safeParse({ decision: 'accepted', name: 'Dana', signature: REAL_SIG }).success).toBe(true);
    expect(PortalDecision.safeParse({ decision: 'accepted', name: 'Dana', signature: 'data:image/png;base64,iVBORw0KGgo=' }).success).toBe(false);
    expect(PortalDecision.safeParse({ decision: 'declined', reason: '  ' }).success).toBe(true);
  });
});

describe('portal totals reconciliation', () => {
  it('an open view that adds up may be signed', () => {
    expect(portalViewProblem(openView())).toBeNull();
    expect(portalViewProblem(openView({ lines: [], totals: { subtotal: 0, tax_percentage: 5, tax: 0, total: 0 }, proposal: { ...openView().proposal!, total_amount: 0 } }))).toBeNull();
    // Hand-typed proposal: total alone, no lines/totals
    expect(portalViewProblem(openView({ lines: undefined, totals: undefined }))).toBeNull();
    // One cent of rounding slack
    expect(portalViewProblem(openView({ totals: { subtotal: 100.01, tax_percentage: 5, tax: 5, total: 105.01 }, proposal: { ...openView().proposal!, total_amount: 105.01 } }))).toBeNull();
  });

  it('an open view that does not add up fails closed', () => {
    expect(portalViewProblem(openView({ totals: { subtotal: 90, tax_percentage: 5, tax: 5, total: 105 } }))).toMatch(/subtotal/);
    expect(portalViewProblem(openView({ totals: { subtotal: 100, tax_percentage: 5, tax: 50, total: 105 } }))).toMatch(/tax/);
    expect(portalViewProblem(openView({ proposal: { ...openView().proposal!, total_amount: 999 } }))).toMatch(/disagrees/);
    expect(portalViewProblem(openView({ totals: undefined }))).toMatch(/present/);
    expect(portalViewProblem(openView({ lines: undefined }))).toMatch(/present/);
    expect(portalViewProblem(openView({ totals: { subtotal: Number.NaN, tax_percentage: 5, tax: 5, total: 105 } }))).toMatch(/not numbers/);
    expect(portalViewProblem(openView({ lines: [{ description: 'Panel', quantity: -1, unit: 'ea', amount: 100 }] }))).toMatch(/quantity/);
    expect(portalViewProblem(openView({ totals: { subtotal: 100, tax_percentage: 500, tax: 5, total: 105 } }))).toMatch(/tax percentage/);
  });

  it('answered and closed views are records, not re-litigated', () => {
    expect(portalViewProblem(openView({ state: 'accepted', totals: { subtotal: 1, tax_percentage: 5, tax: 5, total: 105 } }))).toBeNull();
    expect(portalViewProblem({ state: 'closed', company: { name: 'Alpha Electric' } })).toBeNull();
    expect(portalViewProblem({ state: 'closed', company: { name: ' ' } })).toMatch(/company/);
  });

  it('the page offers no form under numbers that do not add up, and leaks none of them', async () => {
    const html = await render(openView({ totals: { subtotal: 90, tax_percentage: 5, tax: 5, total: 105 } }));
    expect(html).toContain('could not be loaded');
    expect(html).toContain('Alpha Electric');
    expect(html).toContain('href="tel:3065550100"');
    expect(html).not.toContain('Accept and sign');
    expect(html).not.toContain('Panel job');
  });
});

describe('portal contact links', () => {
  it('makes the company phone and email tappable', () => {
    expect(portalContacts({ name: 'A', phone: '+1 (306) 555-0100', email: 'office@alpha.example.ca' })).toEqual([
      { label: '+1 (306) 555-0100', href: 'tel:+13065550100' },
      { label: 'office@alpha.example.ca', href: 'mailto:office@alpha.example.ca' },
    ]);
    expect(portalContacts({ name: 'A' })).toEqual([]);
    expect(portalContacts({ name: 'A', phone: null, email: '  ' })).toEqual([]);
  });

  it('never turns a crafted company record into a link', () => {
    for (const company of [
      { name: 'A', phone: 'javascript:alert(1)' },
      { name: 'A', phone: '306-555-0100 ext 9; rm' },
      { name: 'A', email: 'a@b.ca?subject=x&body=y' },
      { name: 'A', email: '"><script>alert(1)</script>@b.ca' },
      { name: 'A', email: 'not-an-email' },
    ]) {
      for (const contact of portalContacts(company)) expect(contact.href).toBeNull();
    }
  });
});

describe('portal error copy never leaks database internals', () => {
  it('maps known refusals to fixed client copy', () => {
    expect(portalClientRefusal('P0001', 'This proposal has already been answered.')).toEqual({
      status: 409,
      error: 'This proposal has already been answered. Reload the link to see the recorded answer.',
    });
    expect(portalClientRefusal('P0001', 'This link is no longer open. Contact the company for a new one.')?.status).toBe(409);
    expect(portalClientRefusal('P0002', 'This link is not valid.')?.status).toBe(404);
    expect(portalClientRefusal('22023', 'Draw a signature first.')?.status).toBe(400);
  });

  it('an unrecognised database message stays vague, whatever its code', () => {
    expect(portalClientRefusal('P0001', 'proposal_shares row 42 for company 9f2… violates…')).toBeNull();
    expect(portalClientRefusal('42501', 'permission denied for table proposal_shares')).toBeNull();
    expect(portalClientRefusal(undefined, 'This link is not valid.')).toBeNull();
    expect(portalClientRefusal('P0002', undefined)).toBeNull();
  });
});

describe("the client's page states", () => {
  it('a closed link explains recovery with company contact only, and shows no proposal', async () => {
    const html = await render({ state: 'closed', company: { name: 'Alpha Electric', phone: '306-555-0100', email: 'office@alpha.example.ca' } });
    expect(html).toContain('no longer open');
    expect(html).toContain('expired or was withdrawn');
    expect(html).toContain('href="tel:3065550100"');
    expect(html).toContain('href="mailto:office@alpha.example.ca"');
    expect(html).not.toContain('Accept and sign');
  });

  it('invalid, limited and error states recover without enumerating links', async () => {
    expect(await render(openView(), 'not-a-token')).toContain('not valid');
    mocks.load = { status: 'ok', view: null };
    expect(renderToStaticMarkup(await PortalPage({ params: Promise.resolve({ token: newPortalToken() }) }))).toContain('not valid');
    mocks.load = { status: 'limited' };
    expect(renderToStaticMarkup(await PortalPage({ params: Promise.resolve({ token: newPortalToken() }) }))).toContain('Too many requests');
    mocks.load = { status: 'error' };
    const error = renderToStaticMarkup(await PortalPage({ params: Promise.resolve({ token: newPortalToken() }) }));
    expect(error).toContain('could not be loaded');
    expect(error).not.toMatch(/supabase|postgres|rpc|stack/i);
    mocks.load = null;
  });

  it('a malformed payload renders recovery copy instead of crashing', async () => {
    const html = await render({ state: 'open' } as PortalView);
    expect(html).toContain('could not be loaded');
    expect(html).not.toContain('Accept and sign');
  });

  it('an answered link shows the record, no form, and that it cannot be changed here', async () => {
    const html = await render(openView({ state: 'declined', decided_at: '2026-12-21T02:30:00Z', signer_name: null }));
    expect(html).toContain('Declined');
    expect(html).toContain('cannot be used to change it');
    expect(html).toContain('href="tel:3065550100"');
    expect(html).not.toContain('Accept and sign');
  });

  it('quantities keep their fraction and the table is labelled for a phone', async () => {
    const html = await render(openView({ lines: [{ description: 'Cable', quantity: 0.125, unit: 'm', amount: 100 }] }));
    expect(html).toContain('>0.125<');
    expect(html).toContain('Priced items in this proposal');
    expect(html).toContain('overflow-x-auto');
  });
});

describe('the decision form', () => {
  it('offers accept/decline as pressed-state buttons with 48px targets', () => {
    const html = renderToStaticMarkup(createElement(DecisionForm, { token: newPortalToken(), company: 'Alpha Electric' }));
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).not.toContain('role="radio"');
    expect(html.match(/min-h-\[48px\]/g)!.length).toBeGreaterThanOrEqual(4);
    expect(html).toContain('cannot be used to change it afterwards');
    expect(html).toContain('aria-required="true"');
  });
});

describe('the portal answer API', () => {
  const post = (token: string, body: unknown) =>
    POST(new Request(`https://app.example.ca/api/portal/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), {
      params: Promise.resolve({ token }),
    });

  it('answers are never cacheable and carry no referrer', async () => {
    mocks.answer = { ok: true };
    const res = await post(newPortalToken(), { decision: 'accepted', name: 'Dana', signature: REAL_SIG });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
  });

  it('a bad token, a fake signature and a refused answer all stay vague and uncacheable', async () => {
    const bad = await post('short', { decision: 'declined' });
    expect(bad.status).toBe(404);
    expect(bad.headers.get('cache-control')).toContain('no-store');

    const fake = await post(newPortalToken(), { decision: 'accepted', name: 'Dana', signature: 'data:image/png;base64,iVBORw0KGgo=' });
    expect(fake.status).toBe(400);
    expect((await fake.json()).error).toMatch(/signature/i);

    mocks.answer = { ok: false, status: 409, error: 'This proposal has already been answered. Reload the link to see the recorded answer.' };
    const refused = await post(newPortalToken(), { decision: 'declined' });
    expect(refused.status).toBe(409);
    expect(refused.headers.get('cache-control')).toContain('no-store');
    mocks.answer = { ok: true };
  });
});
