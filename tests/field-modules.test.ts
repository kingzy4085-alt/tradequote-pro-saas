import { describe, expect, it } from 'vitest';
import { getModule } from '@/lib/modules';
import { hubTabs } from '@/lib/job-cost';
import { searchTargets } from '@/lib/search';
import { getModuleTools as toolsFor, runAction } from '@/lib/module-tools';
import { parseRecord } from '@/lib/validation';

const row = (o: Record<string, unknown>) => ({ id: '1', title: 'T', status: 'Open', notes: '', created_at: '2026-12-01', ...o }) as never;

describe('field modules depth', () => {
  it('field-logs hidden but preserved; inspections on project hub', () => {
    expect(getModule('field-logs')?.hidden).toBe(true);
    expect(getModule('field-logs')?.table).toBe('field_logs');
    const tabs = hubTabs('owner').map((t) => t.slug);
    expect(tabs).not.toContain('field-logs');
    expect(tabs).toContain('inspections');
  });
  it('tool crib damaged check-in goes to repair, not available', () => {
    const tools = toolsFor('tool-crib')!;
    const out = runAction(tools, 'checkin', row({ status: 'Checked Out', assigned_to: 'Mike' }), { condition: 'Damaged', what: 'cracked case' }, '2026-12-20');
    expect('patch' in out && out.patch.status).toBe('In Repair');
    expect(tools.actions!.map((a) => a.id)).toContain('repaired');
    expect(getModule('tool-crib')!.statuses).toContain('Retired');
  });
  it('tool crib facts/check/search by number and holder', () => {
    const tools = toolsFor('tool-crib')!;
    expect(tools.facts!(row({ status: 'Checked Out', assigned_to: '', due_back: '2026-12-19', tool_number: '' }), '2026-12-20').map((f) => f.text).join(' ')).toMatch(/Late back|nobody named/);
    expect(tools.check!({ status: 'Checked Out' }).length).toBeGreaterThan(1);
    const target = searchTargets('owner').find((t) => t.mod.slug === 'tool-crib');
    expect(target?.columns).toEqual(expect.arrayContaining(['tool_number', 'assigned_to']));
    expect(parseRecord(getModule('tool-crib')!, { title: 'Meter', status: 'Checked Out' }, 'create').ok).toBe(false);
  });
  it('punch and inspections flag blockers, overdue, missing ownership', () => {
    const punch = toolsFor('punch-list')!;
    expect(punch.facts!(row({ status: 'Open', priority: 'Critical / Inspection Blocker', due_date: '2026-12-19' }), '2026-12-20').map((f) => f.text).join(' ')).toMatch(/blocker|Overdue/);
    expect(punch.check!({ priority: 'Critical / Inspection Blocker' }).length).toBeGreaterThan(1);
    const insp = toolsFor('inspections')!;
    expect(insp.facts!(row({ status: 'Scheduled', inspection_date: '2026-12-19' }), '2026-12-20').map((f) => f.text).join(' ')).toMatch(/passed|permit/);
    expect(insp.findings!([row({ status: 'Failed' })], '2026-12-20')[0].text).toMatch(/re-inspection/);
  });
});
