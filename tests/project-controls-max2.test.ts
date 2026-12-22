// Controls maximum depth, second layer: triage views, record facts, form checks,
// guarded workflow steps and templates for every controls register. No DB change.
import { describe, expect, it } from 'vitest';
import { getModule } from '@/lib/modules';
import { getModuleTools, runAction, type ToolRow } from '@/lib/module-tools';
import { ATTENTION_SLUGS, listViewFilter, listViewLabel } from '@/lib/list-views';
import { templatesFor } from '@/lib/module-templates';
import { searchTargets } from '@/lib/search';

const TODAY = '2026-12-20';
const row = (extra: Record<string, unknown>): ToolRow => ({ id: '00000000-0000-4000-8000-000000000001', title: 'Sample', status: '', notes: null, ...extra }) as ToolRow;
const tools = (slug: string) => getModuleTools(slug)!;
const act = (slug: string, id: string, r: ToolRow, answers: Record<string, string>) => runAction(tools(slug), id, r, answers, TODAY);

describe('attention views', () => {
  it('every controls register has one, naming only columns it has', () => {
    expect([...ATTENTION_SLUGS].sort()).toEqual(
      ['cable-testing', 'commissioning', 'defect-liability', 'documents', 'drawings', 'non-conformance', 'quality-control', 'rfis', 'rfp', 'rfq', 'site-vault', 'submittals', 'warranty'].sort()
    );
    for (const slug of ATTENTION_SLUGS) {
      const mod = getModule(slug)!;
      const filter = listViewFilter(slug, 'attention', TODAY)!;
      expect(filter, slug).toBeTruthy();
      expect(listViewLabel(slug, 'attention')).toBe('Needs attention');
      const columns = new Set(['status', 'created_at', 'updated_at', ...mod.fields.map((f) => f.key)]);
      for (const m of filter.matchAll(/(?:^|[(,])([a-z_]+)\./g)) expect(columns, `${slug}.${m[1]}`).toContain(m[1]);
      for (const m of filter.matchAll(/status\.eq\."?([^",)]+)"?/g)) expect(mod.statuses, `${slug} ${m[1]}`).toContain(m[1]);
    }
  });

  it('dates are worked out from today, and other modules have no attention view', () => {
    expect(listViewFilter('rfis', 'attention', TODAY)).toContain(`due_date.lt.${TODAY}`);
    expect(listViewFilter('submittals', 'attention', TODAY)).toContain('created_at.lt.2026-12-06');
    expect(listViewFilter('warranty', 'attention', TODAY)).toContain('expiry_date.lte.2027-02-18');
    expect(listViewFilter('tasks', 'attention', TODAY)).toBeNull();
    expect(listViewLabel('tasks', 'attention')).toBeNull();
    expect(listViewFilter('rfis', 'attention', 'not-a-date')).toBeNull();
    // The views that were already there still work.
    expect(listViewFilter('rfis', 'overdue', TODAY)).toBe(`and(due_date.lt.${TODAY},status.in.("Open"))`);
  });
});

describe('guarded workflow steps', () => {
  it('a chase or visit cannot be booked into the past', () => {
    expect(act('rfis', 'chase', row({ status: 'Open' }), { when: '2026-12-19' })).toHaveProperty('error');
    expect(act('rfis', 'chase', row({ status: 'Open' }), { when: TODAY })).toMatchObject({ patch: { due_date: TODAY } });
    expect(act('defect-liability', 'book', row({ status: 'Open' }), { when: '2026-12-01', who: 'Sam' })).toHaveProperty('error');
  });

  it('issuing a drawing and publishing a document record the revision/version', () => {
    const issued = act('drawings', 'issue', row({ status: 'For Review', revision: '' }), { rev: 'C', when: TODAY });
    expect(issued).toMatchObject({ patch: { status: 'Issued for Construction', revision: 'C', issued_date: TODAY } });
    const published = act('documents', 'publish', row({ status: 'Draft', version: '' }), { rev: '2' });
    expect(published).toMatchObject({ patch: { status: 'Active', version: '2' } });
  });

  it('a vault item with a future expiry cannot be marked expired', () => {
    expect(act('site-vault', 'expire', row({ status: 'Secure', expiry_date: '2027-01-01' }), { what: 'Replaced' })).toHaveProperty('error');
    expect(act('site-vault', 'expire', row({ status: 'Secure', expiry_date: '2026-12-01' }), { what: 'Lapsed' })).toMatchObject({ patch: { status: 'Expired' } });
  });

  it('log-only steps keep the status and leave a dated trail', () => {
    const chased = act('submittals', 'chase', row({ status: 'Pending Review' }), { who: 'Engineer' });
    expect(chased).toMatchObject({ patch: { status: 'Pending Review' } });
    if (!('error' in chased)) expect(String(chased.patch.notes)).toContain(`${TODAY}: Review chased with Engineer`);
    expect(act('warranty', 'chase', row({ status: 'Claimed' }), { who: 'Supplier' })).toMatchObject({ patch: { status: 'Claimed' } });
    expect(act('documents', 'review', row({ status: 'Active' }), { who: 'Sam' })).toMatchObject({ patch: { status: 'Active' } });
  });

  it('closing records who verified or fixed it, and what was checked', () => {
    const closed = act('non-conformance', 'close', row({ status: 'Disposition Pending', disposition: 'Rework' }), { who: 'Sam', what: 'Torque re-checked' });
    if (!('error' in closed)) expect(String(closed.patch.notes)).toContain('Verified and closed by Sam: Torque re-checked');
    const fixed = act('defect-liability', 'fix', row({ status: 'Scheduled' }), { who: 'Sam', what: 'Replaced the GFCI' });
    if (!('error' in fixed)) expect(String(fixed.patch.notes)).toContain('Fixed by Sam: Replaced the GFCI');
  });
});

describe('facts, findings and form checks', () => {
  it('every controls register says what needs doing on the record itself', () => {
    const cases: [string, ToolRow, RegExp][] = [
      ['rfis', row({ status: 'Answered', notes: '2026-11-01: Answer from Engineer: Use 3/0' }), /not closed/],
      ['submittals', row({ status: 'Revise & Resubmit', created_at: '2026-12-01' }), /to resubmit/],
      ['drawings', row({ status: 'Superseded' }), /do not build/],
      ['documents', row({ status: 'Draft', created_at: '2026-12-01' }), /not the copy to work from/],
      ['site-vault', row({ status: 'Secure', expiry_date: '2026-12-01' }), /still marked Secure/],
      ['commissioning', row({ status: 'Failed', notes: '2026-12-01: Failed, tested by Sam. No start' }), /not retested/],
      ['cable-testing', row({ status: 'Fail', created_at: '2026-12-01' }), /retest before energizing/],
      ['quality-control', row({ status: 'Failed', notes: '2026-12-01: Failed, checked by Sam. Loose' }), /not checked again/],
      ['non-conformance', row({ status: 'Open', created_at: '2026-12-01' }), /no disposition/],
      ['defect-liability', row({ status: 'Open', severity: 'Critical', created_at: '2026-12-01' }), /Critical, open/],
      ['warranty', row({ status: 'Claimed', notes: '2026-11-01: Claim started, reference RMA-1. Dead' }), /Claim open/],
    ];
    for (const [slug, r, want] of cases) expect(tools(slug).facts!(r, TODAY).map((f) => f.text).join(' '), slug).toMatch(want);
  });

  it('findings count the stuck records', () => {
    const found = tools('warranty').findings!(
      [row({ status: 'Claimed', notes: '2026-11-01: Claim started, reference RMA-1. Dead' }), row({ status: 'Active' })],
      TODAY
    );
    expect(found.map((f) => f.text)).toEqual(expect.arrayContaining([expect.stringMatching(/claim has been open/), expect.stringMatching(/no end date/)]));
    expect(tools('rfis').findings!([row({ status: 'Open' })], TODAY).map((f) => f.text)).toContain('1 open RFI has nobody named to answer it.');
  });

  it('form checks warn before a save loses the evidence', () => {
    expect(tools('drawings').check!({ status: 'Issued for Construction', issued_date: '2027-01-01' }, TODAY)).toEqual(
      expect.arrayContaining([expect.stringMatching(/revision/), expect.stringMatching(/drawing number/), expect.stringMatching(/future/)])
    );
    expect(tools('site-vault').check!({ status: 'Secure' }, TODAY)).toHaveLength(2);
    expect(tools('non-conformance').check!({ status: 'Closed' }, TODAY)).toEqual(
      expect.arrayContaining([expect.stringMatching(/disposition/), expect.stringMatching(/who raised/)])
    );
    expect(tools('cable-testing').check!({ status: 'Fail' }, TODAY)).toEqual(
      expect.arrayContaining([expect.stringMatching(/cable tag/), expect.stringMatching(/test voltage/), expect.stringMatching(/failing reading/)])
    );
  });
});

describe('templates and global search', () => {
  it('every controls register starts from a template, across the four trades', () => {
    for (const slug of ATTENTION_SLUGS) expect(templatesFor(slug).length, slug).toBeGreaterThanOrEqual(5);
    const titles = ['commissioning', 'quality-control', 'submittals', 'rfis'].flatMap((s) => templatesFor(s).map((t) => t.title)).join(' ');
    expect(titles).toMatch(/Plumbing|DWV|pipe/i);
    expect(titles).toMatch(/HVAC|duct|boiler/i);
    expect(titles).toMatch(/door|framing|wall/i);
  });

  it('global search matches select fields like severity, disposition and confidentiality', () => {
    const targets = searchTargets('owner');
    const columns = (slug: string) => targets.find((t) => t.mod.slug === slug)?.columns ?? [];
    expect(columns('defect-liability')).toContain('severity');
    expect(columns('non-conformance')).toContain('disposition');
    expect(columns('site-vault')).toContain('confidentiality');
    // Site Vault stays PM-only: crew search never queries it.
    expect(searchTargets('electrician').map((t) => t.mod.slug)).not.toContain('site-vault');
  });
});
