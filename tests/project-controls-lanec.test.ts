import { describe, expect, it } from 'vitest';
import { getModule } from '@/lib/modules';
import { parseRecord } from '@/lib/validation';
import { recordEvidenceError, statusChoices, statusMoveAllowed } from '@/lib/status-guards';
import { relatedLinksFor } from '@/lib/related-links';
import { searchColumns } from '@/lib/crud';

const PROJECT = '11111111-1111-4111-8111-111111111111';
const create = (slug: string, body: Record<string, unknown>) => parseRecord(getModule(slug)!, { title: 'x', ...body }, 'create');

describe('lane C: RFQ and bid-opportunity status guards', () => {
  it('moves only along workflow steps', () => {
    expect(statusMoveAllowed('rfq', 'Draft', 'Awarded')).toBe(false);
    expect(statusMoveAllowed('rfq', 'Draft', 'Sent')).toBe(true);
    expect(statusMoveAllowed('rfq', 'Sent', 'Quoted')).toBe(true);
    expect(statusMoveAllowed('rfq', 'Quoted', 'Awarded')).toBe(true);
    expect(statusMoveAllowed('rfq', 'Awarded', 'Draft')).toBe(false);
    expect(statusMoveAllowed('rfq', 'Closed', 'Draft')).toBe(true);
    expect(statusMoveAllowed('rfp', 'Reviewing', 'Won')).toBe(false);
    expect(statusMoveAllowed('rfp', 'Reviewing', 'Bidding')).toBe(true);
    expect(statusMoveAllowed('rfp', 'Bidding', 'Submitted')).toBe(true);
    expect(statusMoveAllowed('rfp', 'Submitted', 'Won')).toBe(true);
    expect(statusMoveAllowed('rfp', 'Won', 'Lost')).toBe(false);
    expect(statusMoveAllowed('rfp', 'No Bid', 'Reviewing')).toBe(true);
    expect(statusChoices('rfq', 'Draft')).toEqual(['Draft', 'Sent', 'Closed']);
    expect(statusChoices('rfp', 'Submitted')).toEqual(['Submitted', 'Won', 'Lost']);
  });

  it('every guarded lane C transition names real statuses', () => {
    for (const slug of ['rfis', 'submittals', 'drawings', 'documents', 'site-vault', 'commissioning', 'cable-testing', 'quality-control', 'non-conformance', 'defect-liability', 'warranty', 'rfq', 'rfp']) {
      const mod = getModule(slug)!;
      for (const from of mod.statuses) {
        for (const to of statusChoices(slug, from) ?? []) expect(mod.statuses, `${slug} ${from}->${to}`).toContain(to);
      }
    }
  });
});

describe('lane C: a status carries its evidence', () => {
  it('create: quoted/awarded RFQ needs supplier and amount; submitted/won bid needs a price', () => {
    expect(create('rfq', { status: 'Quoted', quoted_amount: 10 }).ok).toBe(false); // no supplier
    expect(create('rfq', { status: 'Awarded', vendor: 'Westburne' }).ok).toBe(false); // no amount
    expect(create('rfq', { status: 'Awarded', vendor: 'Westburne', quoted_amount: 10 }).ok).toBe(true);
    expect(create('rfq', { status: 'Draft' }).ok).toBe(true);
    expect(create('rfp', { status: 'Submitted' }).ok).toBe(false);
    expect(create('rfp', { status: 'Won', estimated_value: 5000 }).ok).toBe(true);
    expect(create('rfp', { status: 'Reviewing' }).ok).toBe(true);
  });

  it('create: cable Pass/Fail needs a reading, including the default status', () => {
    expect(create('cable-testing', { status: 'Pass' }).ok).toBe(false);
    const blank = create('cable-testing', {});
    expect(blank.ok && blank.data.status).toBe('Retest'); // no result yet, blank form still saves
    expect(create('cable-testing', { status: 'Pass', reading: '550' }).ok).toBe(true);
    expect(create('cable-testing', { status: 'Retest' }).ok).toBe(true);
  });

  it('merged record: partial edits cannot strip the evidence or contradict expiry', () => {
    const today = '2026-12-20';
    // Clearing the reading off a passed test, or closing an NCR with no disposition
    expect(recordEvidenceError('cable-testing', { status: 'Pass', reading: null }, today)?.field).toBe('reading');
    expect(recordEvidenceError('non-conformance', { status: 'Closed', disposition: null, notes: 'verified' }, today)?.field).toBe('disposition');
    expect(recordEvidenceError('non-conformance', { status: 'Closed', disposition: 'Rework', notes: '' }, today)?.field).toBe('notes');
    expect(recordEvidenceError('quality-control', { status: 'Passed', checked_by: '' }, today)?.field).toBe('checked_by');
    expect(recordEvidenceError('rfis', { status: 'Answered', notes: '' }, today)?.field).toBe('notes');
    expect(recordEvidenceError('rfis', { status: 'Answered', notes: 'Answer: 4 AWG' }, today)).toBeNull();
    expect(recordEvidenceError('defect-liability', { status: 'Closed', notes: '' }, today)?.field).toBe('notes');
    // Only the expiry date moved, status untouched: still caught on the merged record
    expect(recordEvidenceError('warranty', { status: 'Active', expiry_date: '2026-12-19' }, today)?.field).toBe('expiry_date');
    expect(recordEvidenceError('site-vault', { status: 'Expired', expiry_date: '2027-01-01' }, today)?.field).toBe('expiry_date');
    expect(recordEvidenceError('warranty', { status: 'Claimed', expiry_date: '2026-12-19' }, today)).toBeNull();
    // Unguarded modules are untouched
    expect(recordEvidenceError('tasks', { status: 'Done' }, today)).toBeNull();
  });
});

describe('lane C: search covers select fields, status and notes', () => {
  it('severity, disposition and confidentiality are searchable', () => {
    expect(searchColumns(getModule('defect-liability')!)).toContain('severity');
    expect(searchColumns(getModule('non-conformance')!)).toContain('disposition');
    expect(searchColumns(getModule('site-vault')!)).toContain('confidentiality');
    for (const slug of ['rfis', 'drawings', 'warranty', 'rfq', 'rfp']) {
      expect(searchColumns(getModule(slug)!), slug).toEqual(expect.arrayContaining(['title', 'status', 'notes']));
    }
    // Hidden/restricted/computed columns stay out of search
    expect(searchColumns(getModule('projects')!)).not.toContain('contract_value');
  });
});

describe('lane C: related links', () => {
  it('project rows link cable tests on the job and keep their own tag links first', () => {
    const links = relatedLinksFor('commissioning', { title: 'MCC-3 test', project_id: PROJECT, equipment_tag: 'MCC-3' });
    expect(links[0]).toEqual({ label: 'Project hub', href: `/projects/${PROJECT}` });
    expect(links.map((l) => l.href)).toContain('/warranty?q=MCC-3');
    expect(links.map((l) => l.href)).toContain(`/cable-testing?project=${PROJECT}`);
    expect(links.length).toBeLessThanOrEqual(10);
  });

  it('registers cross-link by number, spec section, tag and supplier request', () => {
    expect(relatedLinksFor('submittals', { title: 'Fixtures', spec_section: '26 51 00' }).map((l) => l.href)).toContain('/documents?q=26%2051%2000');
    expect(relatedLinksFor('drawings', { title: 'SLD', drawing_number: 'E-101' }).map((l) => l.href)).toContain('/submittals?q=E-101');
    expect(relatedLinksFor('cable-testing', { title: 'F-12 IR', cable_tag: 'F-12' }).map((l) => l.href)).toContain('/commissioning?q=F-12');
    expect(relatedLinksFor('rfq', { title: 'Switchboard', vendor: 'Westburne' }).map((l) => l.href)).toEqual(
      expect.arrayContaining(['/rfq?q=Switchboard', '/vendors?q=Westburne']),
    );
    expect(relatedLinksFor('rfp', { title: 'Substation', owner_name: 'City' }).map((l) => l.href)).toContain('/proposals?q=Substation');
    expect(relatedLinksFor('site-vault', { title: 'Access list', document_type: 'Contract' }).map((l) => l.href)).toContain('/documents?q=Contract');
  });
});
