// Field/safety maximum depth: status moves follow the workflow steps, a
// status carries its evidence, and the registers are searchable/linked.
import { describe, expect, it } from 'vitest';
import { getModule } from '@/lib/modules';
import { CREATE_START_STATUS, fieldEvidenceProblem, statusChoices, statusMoveAllowed } from '@/lib/status-guards';
import { parseRecord } from '@/lib/validation';
import { templatesFor } from '@/lib/module-templates';
import { relatedLinksFor } from '@/lib/related-links';
import { searchTargets } from '@/lib/search';
import { getModuleTools as toolsFor } from '@/lib/module-tools';

const row = (o: Record<string, unknown>) => ({ id: '1', title: 'T', status: 'Open', notes: '', created_at: '2026-12-01', ...o }) as never;

describe('field/safety status guards', () => {
  it('only moves along the workflow steps', () => {
    expect(statusMoveAllowed('punch-list', 'Open', 'Closed')).toBe(false);
    expect(statusMoveAllowed('punch-list', 'Ready for Review', 'Closed')).toBe(true);
    expect(statusMoveAllowed('punch-list', 'Closed', 'In Progress')).toBe(true);
    expect(statusMoveAllowed('inspections', 'Passed', 'Failed')).toBe(false);
    expect(statusMoveAllowed('inspections', 'Failed', 'Scheduled')).toBe(true);
    expect(statusMoveAllowed('daily-logs', 'Draft', 'Reviewed')).toBe(false);
    expect(statusMoveAllowed('daily-logs', 'Submitted', 'Reviewed')).toBe(true);
    expect(statusMoveAllowed('safety-logs', 'Resolved', 'Under Investigation')).toBe(false);
    expect(statusMoveAllowed('tool-crib', 'Retired', 'Checked Out')).toBe(false);
    expect(statusMoveAllowed('tool-crib', 'Checked Out', 'In Repair')).toBe(true);
    expect(statusChoices('punch-list', 'Open')).toEqual(['Open', 'In Progress', 'Ready for Review']);
    // Signature-derived and timecard statuses are not picker-guarded here.
    expect(statusChoices('loto-permits', 'Draft')).toBeNull();
    expect(statusChoices('timecards', 'Submitted')).toBeNull();
  });

  it('new punch items, inspections and field notes start at the beginning', () => {
    expect(CREATE_START_STATUS['punch-list']).toBe('Open');
    expect(parseRecord(getModule('punch-list')!, { title: 'Plate', status: 'Closed', notes: 'ok' }, 'create').ok).toBe(false);
    expect(parseRecord(getModule('inspections')!, { title: 'Rough-in', status: 'Passed', inspection_date: '2026-12-01' }, 'create').ok).toBe(false);
    expect(parseRecord(getModule('inspections')!, { title: 'Rough-in', status: 'Scheduled' }, 'create').ok).toBe(true);
  });

  it('a status must carry its evidence, on create and merged edits alike', () => {
    expect(fieldEvidenceProblem('daily-logs', { status: 'Submitted', log_date: '2026-12-20', work_done: '' })?.field).toBe('work_done');
    expect(fieldEvidenceProblem('daily-logs', { status: 'Draft' })).toBeNull();
    expect(fieldEvidenceProblem('safety-logs', { status: 'Resolved', incident_date: '2026-12-01', notes: '' })?.field).toBe('notes');
    expect(fieldEvidenceProblem('inspections', { status: 'Failed', inspection_date: '2026-12-01', notes: '' })?.field).toBe('notes');
    expect(fieldEvidenceProblem('inspections', { status: 'Passed', notes: '' })?.field).toBe('inspection_date');
    expect(fieldEvidenceProblem('punch-list', { status: 'Closed', notes: 'Accepted by Sam' })).toBeNull();
    expect(fieldEvidenceProblem('tool-crib', { status: 'Checked Out', assigned_to: 'Mike' })?.field).toBe('due_back');
    expect(fieldEvidenceProblem('tool-crib', { status: 'Lost', notes: '' })?.field).toBe('notes');
    // Imported inventory already out still needs a name and a due-back date.
    expect(parseRecord(getModule('tool-crib')!, { title: 'Meter', status: 'Checked Out', assigned_to: 'Mike' }, 'create').ok).toBe(false);
    expect(parseRecord(getModule('tool-crib')!, { title: 'Meter', status: 'Checked Out', assigned_to: 'Mike', due_back: '2026-12-27' }, 'create').ok).toBe(true);
    expect(parseRecord(getModule('tool-crib')!, { title: 'Meter', status: 'Out for Calibration', assigned_to: 'Cal Lab', due_back: '2027-01-03' }, 'create').ok).toBe(true);
  });
});

describe('field/safety templates, search and links', () => {
  it('templates stock every field/safety register with a generic form', () => {
    for (const slug of ['daily-logs', 'tailgate-logs', 'safety-inspections', 'loto-permits', 'tool-crib', 'safety-logs', 'inspections', 'punch-list']) {
      expect(templatesFor(slug).length, slug).toBeGreaterThanOrEqual(5);
    }
    expect(templatesFor('safety-logs').some((t) => t.values?.incident_type === 'Lost Time')).toBe(true);
  });

  it('global search covers the field/safety registers', () => {
    const targets = searchTargets('owner');
    for (const slug of ['daily-logs', 'tailgate-logs', 'safety-inspections', 'safety-logs', 'loto-permits', 'timecards']) {
      expect(targets.map((t) => t.mod.slug), slug).toContain(slug);
    }
    expect(targets.find((t) => t.mod.slug === 'loto-permits')?.columns).toContain('lock_number');
    expect(targets.find((t) => t.mod.slug === 'safety-logs')?.columns).toContain('severity');
    expect(targets.find((t) => t.mod.slug === 'timecards')?.columns).toContain('employee_name');
  });

  it('field records link to their project siblings; tools link to their holder', () => {
    const punch = relatedLinksFor('punch-list', { project_id: 'p1' });
    expect(punch.map((l) => l.href)).toContain('/inspections?project=p1');
    expect(punch.map((l) => l.href)).toContain('/daily-logs?project=p1');
    expect(punch.length).toBeLessThanOrEqual(10);
    const tool = relatedLinksFor('tool-crib', { title: 'Megger', assigned_to: 'Mike' });
    expect(tool.map((l) => l.href)).toContain('/employees?q=Mike');
    expect(relatedLinksFor('safety-logs', {})).toEqual([]);
  });
});

describe('field/safety findings', () => {
  it('flags duplicate daily logs, unsigned corrective actions and unverified LOTO', () => {
    const daily = toolsFor('daily-logs')!;
    const dupes = daily.findings!([
      row({ status: 'Draft', project_id: 'p1', log_date: '2026-12-20', work_done: 'x' }),
      row({ id: '2', status: 'Submitted', project_id: 'p1', log_date: '2026-12-20', work_done: 'y' }),
    ], '2026-12-20');
    expect(dupes.map((f) => f.text).join(' ')).toMatch(/more than one log|no crew lead/);

    const safety = toolsFor('safety-inspections')!;
    const found = safety.findings!([row({ status: 'Draft', result: 'Corrective Action Needed', record_date: '2026-12-01', findings: '' })], '2026-12-20');
    expect(found.map((f) => f.text).join(' ')).toMatch(/corrective action/);

    const loto = toolsFor('loto-permits')!;
    const permits = loto.findings!([row({ status: 'Released', record_date: '2026-12-19', verification_method: '', release_notes: '' })], '2026-12-20');
    expect(permits.map((f) => f.text).join(' ')).toMatch(/verification method/);
  });

  it('flags blockers by name and tools long past due', () => {
    const punch = toolsFor('punch-list')!;
    const found = punch.findings!([row({ status: 'Open', title: 'GFCI dead', priority: 'Critical / Inspection Blocker', location: 'Room 204', assigned_trade: 'Electrical' })], '2026-12-20');
    expect(found[0].text).toMatch(/GFCI dead is holding up inspection/);

    const crib = toolsFor('tool-crib')!;
    const tools = crib.findings!([row({ status: 'Checked Out', assigned_to: 'Mike', due_back: '2026-11-01', tool_number: 'T-1' })], '2026-12-20');
    expect(tools.map((f) => f.text).join(' ')).toMatch(/month past due/);
  });
});
