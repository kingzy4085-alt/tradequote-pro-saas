// Clients/projects detail edit+delete, proposal polish (blank Prepared-for, GST/HST "yes",
// UTC date), and the floating + overlap — pinned so none of them regress.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { formatLocalDate } from '@/lib/format';
import { Letterhead, printableTaxNumber } from '@/lib/print';

const read = (p: string) => readFileSync(p, 'utf8');

describe('proposal polish', () => {
  it('never prints a non-number as the GST/HST number', () => {
    expect(printableTaxNumber('yes')).toBeNull();
    expect(printableTaxNumber('')).toBeNull();
    expect(printableTaxNumber(null)).toBeNull();
    expect(printableTaxNumber('12345 6789 RT0001')).toBe('12345 6789 RT0001');
    const html = renderToStaticMarkup(createElement(Letterhead, { company: { name: 'A', tax_number: 'yes' }, document: 'Proposal' }));
    expect(html).not.toContain('GST/HST');
  });

  it('dates a proposal by the company province day, not the UTC day', () => {
    // 2026-12-20T03:32Z is still the evening of Dec 19 in Saskatchewan
    expect(formatLocalDate('2026-12-20T03:32:00Z', 'SK')).toContain('Dec 19, 2026');
    expect(formatLocalDate('2026-12-20T03:32:00Z', 'NL')).toContain('Dec 20, 2026');
  });

  it('hides Prepared-for when no client is set, on portal and print', () => {
    for (const p of ['app/portal/[token]/page.tsx', 'app/print/proposal/[id]/page.tsx']) {
      const src = read(p);
      expect(src).not.toContain("client_name || '—'");
      expect(src).toContain('Prepared for');
    }
    expect(read('app/print/proposal/[id]/page.tsx')).toContain('formatLocalDate(p.created_at, company.province)');
    expect(read('app/(app)/proposals/[id]/share-with-client.tsx')).toContain('formatLocalDate(stamp)');
  });
});

describe('client and project detail pages', () => {
  it('both offer edit and delete through the module API', () => {
    expect(read('app/(app)/crm/[id]/page.tsx')).toContain('<RecordEditDelete');
    expect(read('app/(app)/projects/[id]/page.tsx')).toContain('<RecordEditDelete');
    const component = read('components/record-edit-delete.tsx');
    // jsonError() in lib/api.ts sends the per-field messages as `details`
    expect(component).toContain('json.details');
    expect(component).not.toContain('json.errors');
    expect(component).toContain('/api/modules/${slug}/${record.id}');
    expect(component).toContain('Yes, delete this');
    expect(component).toContain('cannot be deleted while other records are linked');
  });

  it('links a project to its client profile when the reader may see clients', () => {
    const src = read('app/(app)/projects/[id]/page.tsx');
    expect(src).toContain('href={`/crm/${project.client_id}`}');
    expect(src).toContain("hasRank(ctx.role, getModule('crm')!.read)");
  });
});

describe('floating + button', () => {
  it('shrinks and clears the safe area on an estimate editor', () => {
    const src = read('components/quick-add.tsx');
    expect(src).toContain('onEstimate');
    expect(src).toContain('env(safe-area-inset-bottom)');
    expect(src).toContain('h-11 w-11');
  });
});
