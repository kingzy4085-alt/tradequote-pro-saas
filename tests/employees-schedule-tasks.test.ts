import { describe, expect, it } from 'vitest';
import { getModule, sentenceLabel } from '@/lib/modules';
import { getModuleTools, type ToolRow } from '@/lib/module-tools';
import { parseRecord } from '@/lib/validation';

const TODAY = '2026-12-19';
const row = (extra: Record<string, unknown>): ToolRow =>
  ({ id: '00000000-0000-4000-8000-000000000001', title: 'Sample', status: '', notes: null, ...extra }) as ToolRow;

describe('sentenceLabel keeps acronyms', () => {
  it('does not lowercase RFIs / LOTO', () => {
    expect(sentenceLabel('RFIs')).toBe('RFIs');
    expect(sentenceLabel('RFI')).toBe('RFI');
    expect(sentenceLabel('Crew Booking')).toBe('crew booking');
    expect(sentenceLabel('LOTO Permits')).toBe('LOTO permits');
  });
});

describe('employees tools', () => {
  const tools = getModuleTools('employees')!;
  it('flags missing cost, contact and ticket date', () => {
    const facts = tools.facts!(row({ status: 'Active' }), TODAY).map((f) => f.text);
    expect(facts).toContain('No ticket expiry date');
    expect(facts).toContain('No hourly cost');
    expect(facts).toContain('No phone or email');
    expect(tools.check!({ status: 'Active' }, TODAY)).toHaveLength(4);
  });
  it('is quiet for a complete active employee', () => {
    const complete = row({ status: 'Active', ticket_expiry: '2028-01-01', hourly_cost: 45, phone: '306-555-0100', email: 'a@example.com' });
    expect(tools.facts!(complete, TODAY)).toEqual([]);
  });
});

describe('crew schedule tools', () => {
  const tools = getModuleTools('crew-schedule')!;
  it('flags missing start/site and passed start', () => {
    expect(tools.facts!(row({ status: 'Scheduled' }), TODAY).map((f) => f.text)).toEqual(['No start date', 'No site or project', 'No shift picked']);
    expect(tools.facts!(row({ status: 'Scheduled', start_date: '2026-12-01', location: 'Site' }), TODAY).map((f) => f.text)).toContain('Start passed, not marked on site');
  });
  it('server refuses end before start', () => {
    const mod = getModule('crew-schedule')!;
    expect(parseRecord(mod, { title: 'Crew A', status: 'Scheduled', start_date: '2026-12-20', end_date: '2026-12-19' }, 'create').ok).toBe(false);
    expect(parseRecord(mod, { title: 'Crew A', status: 'Scheduled', start_date: '2026-12-19', end_date: '2026-12-20' }, 'create').ok).toBe(true);
  });
});

describe('tasks tools', () => {
  const tools = getModuleTools('tasks')!;
  it('flags overdue, unassigned, undated', () => {
    expect(tools.facts!(row({ status: 'To Do', due_date: '2026-12-17' }), TODAY).map((f) => f.text)).toEqual(['Overdue by 2 days', 'Nobody assigned', 'No project linked']);
    expect(tools.facts!(row({ status: 'In Progress', assigned_to: 'Mike' }), TODAY).map((f) => f.text)).toEqual(['No due date', 'No project linked']);
    expect(tools.facts!(row({ status: 'Done' }), TODAY)).toEqual([]);
    expect(tools.check!({}, TODAY)).toHaveLength(3); // unassigned, undated, unlinked
  });
  it('calculator fills a working-day due date', () => {
    const result = tools.calculator!.run({ hours: '12', perDay: '4', start: '2026-12-21' }, TODAY);
    expect(typeof result).not.toBe('string');
    if (typeof result !== 'string') {
      expect(result.lines).toContainEqual(['Working days', '3']);
      expect(result.fill?.due_date).toBe('2026-12-23');
    }
  });
});
