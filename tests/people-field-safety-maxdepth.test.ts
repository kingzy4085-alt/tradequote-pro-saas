import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { getModule } from '@/lib/modules';
import { getModuleTools, runAction, summarize, type ToolRow } from '@/lib/module-tools';
import { CREATE_START_STATUS, statusChoices, statusMoveAllowed } from '@/lib/status-guards';
import { relatedLinksFor } from '@/lib/related-links';
import { parseRecord } from '@/lib/validation';

const TODAY = '2026-12-20';
const PROJECT = '00000000-0000-4000-8000-0000000000aa';
const row = (extra: Record<string, unknown>): ToolRow =>
  ({ id: '00000000-0000-4000-8000-000000000001', title: 'Sample', status: '', notes: null, created_at: '2026-12-01', ...extra }) as ToolRow;
const read = (path: string) => readFileSync(path, 'utf8');

describe('people/field/safety status guards', () => {
  it('generic picker cannot jump a workflow, but workflow moves pass', () => {
    // Bypasses that used to be one picker click
    expect(statusMoveAllowed('punch-list', 'Open', 'Closed')).toBe(false);
    expect(statusMoveAllowed('safety-logs', 'Open', 'Resolved')).toBe(true); // resolve action allows it, with cause asked
    expect(statusMoveAllowed('daily-logs', 'Draft', 'Reviewed')).toBe(false);
    expect(statusMoveAllowed('projects', 'Planning', 'Complete')).toBe(false);
    expect(statusMoveAllowed('crm', 'Active Client', 'Lead')).toBe(false);
    expect(statusMoveAllowed('tool-crib', 'Available', 'In Repair')).toBe(false);
    expect(statusMoveAllowed('inspections', 'Passed', 'Failed')).toBe(false);
    expect(statusMoveAllowed('crew-schedule', 'Complete', 'On Site')).toBe(false);
    // Moves the workflow buttons offer
    expect(statusMoveAllowed('punch-list', 'Ready for Review', 'Closed')).toBe(true);
    expect(statusMoveAllowed('daily-logs', 'Submitted', 'Reviewed')).toBe(true);
    expect(statusMoveAllowed('projects', 'Active', 'Complete')).toBe(true);
    expect(statusMoveAllowed('tool-crib', 'Checked Out', 'In Repair')).toBe(true);
    expect(statusMoveAllowed('inspections', 'Failed', 'Re-inspect')).toBe(true);
    expect(statusMoveAllowed('crew-schedule', 'Cancelled', 'Scheduled')).toBe(true);
    expect(statusMoveAllowed('tasks', 'In Progress', 'To Do')).toBe(true);
    expect(statusChoices('punch-list', 'Open')).toEqual(['Open', 'In Progress', 'Ready for Review']);
  });

  it('every workflow action move is allowed by the guard (no orphan steps)', () => {
    for (const slug of ['crm', 'projects', 'employees', 'crew-schedule', 'tasks', 'punch-list', 'inspections', 'tool-crib', 'field-logs', 'daily-logs', 'safety-logs']) {
      const tools = getModuleTools(slug)!;
      for (const action of tools.actions) {
        for (const from of action.from) {
          const out = runAction(tools, action.id, row({ status: from, title: 'Crew A', assigned_to: 'Mike', due_back: '2026-12-27', start_date: '2026-12-01', end_date: '2026-12-18' }), {
            who: 'Mike', what: 'Done', when: '2026-12-27', start: '2026-12-21', end: '2026-12-22', cause: 'Guard missing', condition: 'Good', days: '1 day', phone: '306-555-0100', email: '', cost: '52',
          }, TODAY);
          if ('patch' in out && typeof out.patch.status === 'string' && out.patch.status !== from) {
            expect(statusMoveAllowed(slug, from, out.patch.status), `${slug} ${action.id} ${from} -> ${out.patch.status}`).toBe(true);
          }
        }
      }
    }
  });

  it('new field records start at the beginning; stocking-up records do not have to', () => {
    for (const slug of ['field-logs', 'punch-list', 'inspections', 'tasks']) {
      expect(CREATE_START_STATUS[slug]).toBe(getModule(slug)!.statuses[0]);
    }
    expect(parseRecord(getModule('punch-list')!, { title: 'Plate', status: 'Closed' }, 'create').ok).toBe(false);
    expect(parseRecord(getModule('inspections')!, { title: 'Rough-in', status: 'Passed' }, 'create').ok).toBe(false);
    expect(parseRecord(getModule('tasks')!, { title: 'Order', status: 'Done' }, 'create').ok).toBe(false);
    expect(parseRecord(getModule('tasks')!, { title: 'Order', status: 'To Do' }, 'create').ok).toBe(true);
    // Existing active client / job / tool already out are legitimate entries
    expect(parseRecord(getModule('crm')!, { title: 'Acme', status: 'Active Client' }, 'create').ok).toBe(true);
    expect(parseRecord(getModule('projects')!, { title: 'Job', status: 'Active' }, 'create').ok).toBe(true);
    expect(parseRecord(getModule('tool-crib')!, { title: 'Meter', status: 'Checked Out', assigned_to: 'Mike', due_back: '2026-12-27' }, 'create').ok).toBe(true);
  });

  it('new workflow steps: crew reopen, task back, inspection ready to re-inspect', () => {
    const crew = runAction(getModuleTools('crew-schedule')!, 'reopen', row({ status: 'Cancelled' }), { what: 'Job back on' }, TODAY);
    expect('patch' in crew && crew.patch.status).toBe('Scheduled');
    const task = runAction(getModuleTools('tasks')!, 'back', row({ status: 'In Progress' }), { what: '' }, TODAY);
    expect('patch' in task && task.patch.status).toBe('To Do');
    const insp = runAction(getModuleTools('inspections')!, 'ready-reinspect', row({ status: 'Failed' }), { what: 'Covers on' }, TODAY);
    expect('patch' in insp && insp.patch.status).toBe('Re-inspect');
  });
});

describe('people/field/safety validation consistency', () => {
  it('tool out needs holder and due date; tool in cannot keep a holder', () => {
    const mod = getModule('tool-crib')!;
    expect(parseRecord(mod, { title: 'Meter', status: 'Out for Calibration', assigned_to: 'Lab', due_back: null }, 'create').ok).toBe(false);
    expect(parseRecord(mod, { title: 'Meter', status: 'Checked Out', assigned_to: null, due_back: '2026-12-27' }, 'update').ok).toBe(false);
    expect(parseRecord(mod, { status: 'Available', assigned_to: 'Mike', due_back: '2026-12-27' }, 'update').ok).toBe(false);
    expect(parseRecord(mod, { status: 'Available', assigned_to: null, due_back: null }, 'update').ok).toBe(true);
    // Partial update that does not carry the holder is left to the server clear
    expect(parseRecord(mod, { status: 'Available' }, 'update').ok).toBe(true);
    expect(read('lib/crud.ts')).toContain("parsed.data.assigned_to = null");
  });

  it('timecard day cannot pass 24 hours; employee cost typo guard', () => {
    const cards = getModule('timecards')!;
    expect(parseRecord(cards, { title: 'Job', employee_name: 'Mike', regular_hours: 16, overtime_hours: 9 }, 'create').ok).toBe(false);
    expect(parseRecord(cards, { title: 'Job', employee_name: 'Mike', regular_hours: 10, overtime_hours: 2 }, 'create').ok).toBe(true);
    expect(parseRecord(getModule('employees')!, { title: 'Mike', hourly_cost: 5200 }, 'create').ok).toBe(false);
    expect(parseRecord(getModule('employees')!, { title: 'Mike', hourly_cost: 52 }, 'create').ok).toBe(true);
  });
});

describe('people/field/safety related links', () => {
  it('field rows link to the hub and sibling registers on the job', () => {
    const links = relatedLinksFor('punch-list', { project_id: PROJECT, location: 'Room 204' });
    expect(links).toContainEqual({ label: 'Project hub', href: `/projects/${PROJECT}` });
    expect(links.map((l) => l.href)).toContain(`/inspections?project=${PROJECT}`);
    expect(links.map((l) => l.href)).toContain(`/daily-logs?project=${PROJECT}`);
    expect(links.map((l) => l.href)).not.toContain(`/punch-list?project=${PROJECT}`);
  });

  it('client, project, crew, task and tool rows cross-link by name', () => {
    expect(relatedLinksFor('crm', { title: 'Acme Plant' }).map((l) => l.href)).toContain('/projects?q=Acme%20Plant');
    const project = relatedLinksFor('projects', { id: PROJECT, client_id: 'c1' });
    expect(project.map((l) => l.href)).toContain(`/crew-schedule?project=${PROJECT}`);
    expect(project).toContainEqual({ label: 'Client', href: '/crm/c1' });
    expect(relatedLinksFor('crew-schedule', { title: 'Mike' }).map((l) => l.href)).toContain('/timecards?q=Mike');
    expect(relatedLinksFor('tasks', { assigned_to: 'Mike' }).map((l) => l.href)).toContain('/timecards?q=Mike');
    expect(relatedLinksFor('tool-crib', { title: 'Meter', tool_number: 'T-9', assigned_to: 'Mike' }).map((l) => l.href)).toContain('/tool-crib?q=Mike');
    expect(relatedLinksFor('projects', {})).toEqual([]);
  });
});

describe('people/field/safety findings depth', () => {
  it('field logs flag orphan, unlocated and stale open notes', () => {
    const tools = getModuleTools('field-logs')!;
    const out = summarize(tools, [row({ status: 'Logged', created_at: '2026-12-01' })], TODAY);
    expect(out.findings.map((f) => f.text).join(' ')).toMatch(/not linked to a project/);
    expect(out.findings.map((f) => f.text).join(' ')).toMatch(/no location/);
    expect(tools.facts!(row({ status: 'Logged', project_id: PROJECT, location: 'Grid C', author: 'Mike' }), TODAY).map((f) => f.text).join(' ')).not.toMatch(/No project/);
  });

  it('daily logs flag a double entry for the same job and date', () => {
    const tools = getModuleTools('daily-logs')!;
    const rows = [
      row({ status: 'Submitted', project_id: PROJECT, log_date: '2026-12-19', work_done: 'Tie-in', crew_count: 2, hours: 16 }),
      row({ id: '2', status: 'Draft', project_id: PROJECT, log_date: '2026-12-19', work_done: 'Tie-in', crew_count: 2, hours: 16 }),
    ];
    expect(summarize(tools, rows, TODAY).findings.map((f) => f.text).join(' ')).toMatch(/double entry/);
  });

  it('tailgate, safety inspection and LOTO flag missing written evidence', () => {
    const tailgate = getModuleTools('tailgate-logs')!;
    expect(tailgate.check!({ topic: 'FLHA', meeting_date: TODAY }, TODAY).join(' ')).toMatch(/No hazards/);
    const safety = getModuleTools('safety-inspections')!;
    const out = summarize(safety, [row({ status: 'Draft', result: 'Corrective Action Needed', corrective_actions: '' })], TODAY);
    expect(out.findings.map((f) => f.text).join(' ')).toMatch(/none is written down/);
    const loto = getModuleTools('loto-permits')!;
    expect(loto.facts!(row({ status: 'Verified Zero Energy', authorized_person: 'Mike', verification_method: '' }), TODAY).map((f) => f.text).join(' ')).toMatch(/no verification method/);
  });

  it('role-safe worker picker is wired without opening employees', () => {
    expect(read('lib/crud.ts')).toContain("type === 'worker'");
    expect(read('lib/crud.ts')).toContain("rpc('timecard_workers')");
    expect(read('components/module-page.tsx')).toContain('WORKER_NAME_FIELDS');
    expect(read('components/module-tools.tsx')).toContain('useWorkerNames');
    // Employees stay admin-only in the registry
    expect(getModule('employees')!.read).toBe(4);
  });
});
