import { describe, expect, it } from 'vitest';
import { getModule } from '@/lib/modules';
import { parseRecord } from '@/lib/validation';
import { CREATE_START_STATUS, statusChoices, statusMoveAllowed } from '@/lib/status-guards';
import { relatedLinksFor } from '@/lib/related-links';
import { hubTabs } from '@/lib/job-cost';

const PROJECT = '11111111-1111-4111-8111-111111111111';

describe('controls/resources status guards', () => {
  it('new workflow records start at the beginning, not at the end', () => {
    for (const [slug, start] of Object.entries(CREATE_START_STATUS)) {
      const mod = getModule(slug)!;
      expect(parseRecord(mod, { title: 'x', status: start }, 'create').ok, slug).toBe(true);
      const end = mod.statuses.find((s) => s !== start && !mod.systemStatuses?.includes(s))!;
      const refused = parseRecord(mod, { title: 'x', status: end }, 'create');
      expect(refused.ok, `${slug} create as ${end}`).toBe(false);
    }
  });

  it('moves only along workflow steps', () => {
    expect(statusMoveAllowed('rfis', 'Open', 'Answered')).toBe(true);
    expect(statusMoveAllowed('rfis', 'Open', 'Closed')).toBe(false);
    expect(statusMoveAllowed('hiring', 'Applied', 'Hired')).toBe(false);
    expect(statusMoveAllowed('hiring', 'Offer', 'Hired')).toBe(true);
    expect(statusMoveAllowed('drawings', 'Superseded', 'Issued for Construction')).toBe(false);
    expect(statusMoveAllowed('equipment', 'Retired', 'In Yard')).toBe(true);
    expect(statusMoveAllowed('rfis', 'Open', 'Open')).toBe(true);
    expect(statusMoveAllowed('tasks', 'To Do', 'Done')).toBe(true); // unguarded module
    expect(statusChoices('rfis', 'Open')).toEqual(['Open', 'Answered']);
    expect(statusChoices('tasks', 'To Do')).toBeNull();
  });

  it('every guarded transition names real statuses of its module', () => {
    for (const slug of ['rfis', 'submittals', 'drawings', 'documents', 'site-vault', 'commissioning', 'cable-testing', 'quality-control', 'non-conformance', 'defect-liability', 'warranty', 'vendors', 'employees', 'hiring', 'equipment', 'equipment-rentals', 'fleet', 'maintenance']) {
      const mod = getModule(slug)!;
      for (const from of mod.statuses) {
        for (const to of statusChoices(slug, from) ?? []) expect(mod.statuses, `${slug} ${from}->${to}`).toContain(to);
      }
    }
  });

  it('status cannot contradict its own expiry date', () => {
    const warranty = getModule('warranty')!;
    expect(parseRecord(warranty, { title: 'x', status: 'Active', expiry_date: '2020-01-01' }, 'create').ok).toBe(false);
    expect(parseRecord(warranty, { title: 'x', status: 'Expired', expiry_date: '2999-01-01' }, 'create').ok).toBe(false);
    expect(parseRecord(warranty, { title: 'x', status: 'Expired', expiry_date: '2020-01-01' }, 'create').ok).toBe(true);
    const vault = getModule('site-vault')!;
    expect(parseRecord(vault, { title: 'x', status: 'Secure', expiry_date: '2020-01-01' }, 'create').ok).toBe(false);
  });

  it('create guards: location, revision, quoted amount, off-rent date', () => {
    expect(parseRecord(getModule('equipment')!, { title: 'x', status: 'On Site' }, 'create').ok).toBe(false);
    expect(parseRecord(getModule('equipment')!, { title: 'x', status: 'On Site', location: 'Unit 3' }, 'create').ok).toBe(true);
    expect(parseRecord(getModule('drawings')!, { title: 'x', status: 'Issued for Construction' }, 'create').ok).toBe(false);
    expect(parseRecord(getModule('drawings')!, { title: 'x', status: 'Issued for Construction', revision: 'C' }, 'create').ok).toBe(true);
    expect(parseRecord(getModule('rfq')!, { title: 'x', status: 'Quoted', vendor: 'Westburne' }, 'create').ok).toBe(false);
    expect(parseRecord(getModule('rfq')!, { title: 'x', status: 'Quoted', vendor: 'Westburne', quoted_amount: 10 }, 'create').ok).toBe(true);
    expect(parseRecord(getModule('equipment-rentals')!, { title: 'x', status: 'Returned' }, 'create').ok).toBe(false);
  });
});

describe('related links', () => {
  it('controls records link to the project hub and sibling registers on that job', () => {
    const links = relatedLinksFor('rfis', { title: 'Feeder?', project_id: PROJECT });
    expect(links[0]).toEqual({ label: 'Project hub', href: `/projects/${PROJECT}` });
    expect(links.map((l) => l.href)).toContain(`/drawings?project=${PROJECT}`);
    expect(links.map((l) => l.href)).not.toContain(`/rfis?project=${PROJECT}`);
    expect(relatedLinksFor('rfis', { title: 'Feeder?' })).toEqual([]);
  });

  it('resources link by the name/tag the other list searches', () => {
    expect(relatedLinksFor('vendors', { title: 'Westburne — Regina' }).map((l) => l.href)).toContain('/rfq?q=Westburne%20%E2%80%94%20Regina');
    expect(relatedLinksFor('employees', { title: 'Tessa Nguyen' }).map((l) => l.href)).toContain('/timecards?q=Tessa%20Nguyen');
    expect(relatedLinksFor('warranty', { title: 'MCC-4 breaker', equipment_tag: 'MCC-4' }).map((l) => l.href)).toContain('/commissioning?q=MCC-4');
    expect(relatedLinksFor('maintenance', { title: 'Oil change', asset: 'Unit 14' }).map((l) => l.href)).toEqual(
      expect.arrayContaining(['/equipment?q=Unit%2014', '/fleet?q=Unit%2014'])
    );
    expect(relatedLinksFor('warehouse-inventory', { title: 'Connector', sku: 'EMT-34' }).map((l) => l.href)).toContain('/purchase-orders?q=EMT-34');
    expect(relatedLinksFor('equipment-rentals', { title: 'Lift', supplier: 'United', project_id: PROJECT }).map((l) => l.href)).toEqual(
      expect.arrayContaining([`/projects/${PROJECT}`, '/vendors?q=United'])
    );
  });

  it('short or missing terms make no links', () => {
    expect(relatedLinksFor('vendors', { title: 'A' })).toEqual([]);
    expect(relatedLinksFor('maintenance', { title: 'x', asset: '' })).toEqual([]);
  });
});

describe('project hub tabs', () => {
  it('covers every project-linked controls/resources register a role may read', () => {
    const owner = hubTabs('owner').map((t) => t.slug as string);
    for (const slug of ['tasks', 'crew-schedule', 'safety-logs', 'equipment-rentals', 'purchase-orders', 'payables', 'receivables', 'estimates', 'proposals']) {
      expect(owner, slug).toContain(slug);
      expect(getModule(slug)!.fields.some((f) => f.type === 'project'), `${slug} has project link`).toBe(true);
    }
    const crew = hubTabs('electrician').map((t) => t.slug as string);
    expect(crew).not.toContain('payables');
    expect(crew).toContain('tasks');
  });
});
