// Standard wording on safety records, and the printed LOTO permit's sign-off sequence and footer.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ page: null as unknown }));
vi.mock('@/lib/context', async (original) => ({ ...(await original<typeof import('@/lib/context')>()), getPageContext: async () => mocks.page }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

import PrintRecord from '@/app/print/record/[module]/[id]/page';
import RecordEditor from '@/components/record-editor';
import { getModule } from '@/lib/modules';
import { RECORD_WORDING, addWording, wordingFor } from '@/lib/record-wording';
import { RECORD_MODULES, recordRef, type RecordRow } from '@/lib/records';

const ID = '7f3a9c2e-1b4d-4e8f-9a6b-2c5d8e1f0a37';
const COMPANY = { id: '00000000-0000-4000-8000-000000000001', name: 'Alpha Electric', province: 'MB' };
const sig = (slot: string, name: string, at: string) => ({ slot, name, signature: 'data:image/png;base64,AAAA', signed_at: at });
const permit = (over: Partial<RecordRow> = {}): RecordRow => ({
  id: ID,
  company_id: COMPANY.id,
  title: 'LOTO-0412 Conveyor 7 drive',
  status: 'Locked Out',
  notes: null,
  photos: [],
  signatures: [sig('lock_on', 'Dana Ruiz', '2026-12-17T15:04:00Z')],
  reopen_log: [],
  equipment_isolated: 'Conveyor 7 drive motor',
  authorized_person: 'Dana Ruiz',
  lock_number: 'L-22',
  record_date: '2026-12-17',
  isolation_points: 'Breaker 14 in panel MCC-2 switched OFF, locked and tagged.',
  energy_sources: ['Electrical'],
  ppe: ['Safety glasses'],
  project_id: null,
  ...over,
});

describe('common wording', () => {
  it('only offers wording for long text boxes that exist on that record', () => {
    for (const [slug, fields] of Object.entries(RECORD_WORDING)) {
      expect(RECORD_MODULES[slug], slug).toBeDefined();
      const mod = getModule(slug)!;
      for (const key of Object.keys(fields)) expect(mod.fields.find((f) => f.key === key)?.type, `${slug}.${key}`).toBe('textarea');
    }
  });

  it('covers every step a LOTO permit asks to be written down', () => {
    for (const key of ['isolation_points', 'verification_method', 'release_notes']) expect(wordingFor('loto-permits', key).length, key).toBeGreaterThan(0);
    const verify = wordingFor('loto-permits', 'verification_method').flatMap((g) => g.lines).join(' ');
    expect(verify).toMatch(/proved on a known live source/);
    expect(verify).toMatch(/proved again after the test/);
  });

  it('has no repeated lines, and every line fits a text box many times over', () => {
    for (const fields of Object.values(RECORD_WORDING)) {
      for (const groups of Object.values(fields)) {
        const lines = groups.flatMap((g) => g.lines);
        expect(new Set(lines).size).toBe(lines.length);
        expect(lines.join('\n').length).toBeLessThan(10_000) // the long-text limit in lib/validation.ts;
      }
    }
  });

  it('adds a line on its own line, once', () => {
    expect(addWording('', 'A.')).toBe('A.');
    expect(addWording('Done.  \n', 'A.')).toBe('Done.\nA.');
    expect(addWording('Done.\nA.', 'A.')).toBe('Done.\nA.');
    expect(addWording('Done.', '  ')).toBe('Done.');
    expect(wordingFor('loto-permits', 'lock_number')).toEqual([]);
    expect(wordingFor('nope', 'x')).toEqual([]);
  });

  it('shows the picker under the LOTO text boxes that are still open', () => {
    const html = renderToStaticMarkup(createElement(RecordEditor, { slug: 'loto-permits', initial: permit({ status: 'Draft', signatures: [] }), canWrite: true, canReopen: false, canDelete: false, userRank: 2 }));
    expect(html).toContain('data-testid="wording-isolation_points"');
    expect(html).toContain('+ Add common wording');
    expect(html).toContain('Double block and bleed');
  });

  it('hides the picker once the box is signed for', () => {
    const html = renderToStaticMarkup(createElement(RecordEditor, { slug: 'loto-permits', initial: permit(), canWrite: true, canReopen: false, canDelete: false, userRank: 2 }));
    expect(html).not.toContain('data-testid="wording-isolation_points"');
    expect(html).toContain('data-testid="wording-verification_method"');
  });

  it('shows no picker to someone who cannot edit', () => {
    const html = renderToStaticMarkup(createElement(RecordEditor, { slug: 'loto-permits', initial: permit({ status: 'Draft', signatures: [] }), canWrite: false, canReopen: false, canDelete: false, userRank: 1 }));
    expect(html).not.toContain('Add standard wording');
  });
});

describe('printed LOTO permit', () => {
  const print = async (row: RecordRow) => {
    mocks.page = { status: 'ok', ctx: { supabase: fakeSupabase({ loto_permits: [row], companies: [COMPANY] }), role: 'foreman', canWrite: true, company: COMPANY, user: { id: 'u1' } } };
    return renderToStaticMarkup(await PrintRecord({ params: Promise.resolve({ module: 'loto-permits', id: ID }) }));
  };

  it('lists each step in order with who signed it', async () => {
    const html = await print(permit());
    const table = html.slice(html.indexOf('data-testid="sign-off-sequence"'), html.indexOf('</table>'));
    expect(table.indexOf('Lock-on')).toBeLessThan(table.indexOf('Zero energy verification'));
    expect(table.indexOf('Zero energy verification')).toBeLessThan(table.indexOf('Lock-off'));
    expect(table).toContain('Dana Ruiz');
    expect(table.match(/Not signed/g)).toHaveLength(2);
    expect(html).toContain('Not final');
  });

  it('carries a reference, the print time and what the permit does not replace', async () => {
    const html = await print(permit());
    expect(recordRef(ID)).toBe('7F3A9C2E');
    expect(html).toContain('LOTO Permit ref. 7F3A9C2E');
    expect(html).toContain('Printed ');
    expect(html).toContain('written lockout procedure');
    expect(html).toContain('Signed electronically');
  });
});

describe('blanks left in the wording', () => {
  it('names the boxes that still hold a blank', async () => {
    const { blanksLeft } = await import('@/lib/record-wording');
    const labels = { isolation_points: 'Isolation Points', verification_method: 'How Zero Energy Was Verified' };
    expect(blanksLeft({ isolation_points: 'Breaker __ in panel 2', verification_method: 'Tested.' }, labels)).toEqual(['Isolation Points']);
    expect(blanksLeft({ isolation_points: 'Breaker 14 in panel 2' }, labels)).toEqual([]);
  });

  it('keeps the sign button off and says why while a blank is left', () => {
    const html = renderToStaticMarkup(createElement(RecordEditor, { slug: 'loto-permits', initial: permit({ status: 'Draft', signatures: [], isolation_points: 'Breaker __ in panel __ switched OFF, locked and tagged.' }), canWrite: true, canReopen: false, canDelete: false, userRank: 2 }));
    expect(html).toContain('data-testid="blanks-left"');
    expect(html).toContain('Fill in or remove the blanks (__) in: Isolation Points');
  });

  it('never offers a release line that leaves the equipment locked out', () => {
    const release = wordingFor('loto-permits', 'release_notes').flatMap((g) => g.lines).join(' ');
    expect(release).not.toMatch(/left locked out|handed over/i);
    const tryStart = wordingFor('loto-permits', 'verification_method').flatMap((g) => g.lines).find((l) => l.includes('try-start'));
    expect(tryStart).toMatch(/does not prove electrical parts are dead/);
  });
});
