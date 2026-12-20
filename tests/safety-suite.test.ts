// Safety suite list depth: daily logs, tailgate, safety inspections, LOTO and safety logs
// totals/findings/facts/checks, plus the daily-log hours guard. Sign-off itself is covered
// by tests/safety.test.ts against the database rules.
import { describe, expect, it } from 'vitest';
import { getModule } from '@/lib/modules';
import { getModuleTools, summarize, type ToolRow } from '@/lib/module-tools';
import { parseRecord } from '@/lib/validation';
import { attendeeCount, derivedStatus, hasAttendeeSignIn, nextSlots, recordConfig, signatureTime, withDerivedRecordState } from '@/lib/records';

const TODAY = '2026-12-20';
const row = (extra: Record<string, unknown>): ToolRow => ({ id: 'x', title: 'Sample', status: '', notes: null, ...extra }) as ToolRow;
const tools = (slug: string) => getModuleTools(slug)!;

describe('daily logs', () => {
  it('counts drafts, reviewed share and crew hours for the week', () => {
    const out = summarize(tools('daily-logs'), [
      row({ status: 'Draft', log_date: '2026-12-20', hours: 40 }),
      row({ status: 'Reviewed', log_date: '2026-12-19', hours: 32 }),
      row({ status: 'Reviewed', log_date: '2026-12-01', hours: 99 }),
    ], TODAY);
    expect(out.tiles.map((t) => t.value)).toEqual(['1', '0', '67%', '72']);
  });

  it('flags stale drafts, blank work and impossible hours', () => {
    const t = tools('daily-logs');
    const bad = row({ status: 'Draft', log_date: '2026-12-10', crew_count: 2, hours: 40, work_done: '' });
    expect(t.facts!(bad, TODAY).map((f) => f.text)).toContain('Hours look too high for the crew');
    expect(t.findings!([bad], TODAY).map((f) => f.text).join(' ')).toMatch(/more than 2 days old/);
    expect(t.check!({ log_date: '', crew_count: '0', hours: '8' }, TODAY).join(' ')).toMatch(/Crew count is zero/);
  });

  it('calculator fills crew count and total hours', () => {
    const out = tools('daily-logs').calculator!.run({ crew: '6', each: '9.5' }, TODAY);
    expect(typeof out).not.toBe('string');
    if (typeof out !== 'string') expect(out.fill).toEqual({ crew_count: '6', hours: '57' });
    expect(tools('daily-logs').calculator!.run({ crew: '6', each: '25' }, TODAY)).toMatch(/more than 24/);
  });

  it('server refuses negative or impossible crew hours', () => {
    const mod = getModule('daily-logs')!;
    expect(parseRecord(mod, { title: 'Day', crew_count: -1 }, 'create').ok).toBe(false);
    expect(parseRecord(mod, { title: 'Day', crew_count: 2, hours: 49 }, 'create').ok).toBe(false);
    expect(parseRecord(mod, { title: 'Day', crew_count: 2, hours: 20 }, 'create').ok).toBe(true);
  });
});

describe('tailgate meetings', () => {
  it('counts sign-off backlog and attendees, with no list steps around sign-off', () => {
    const t = tools('tailgate-logs');
    expect(t.actions).toEqual([]);
    const out = summarize(t, [
      row({ status: 'Needs Sign-off', meeting_date: '2026-12-18', attendees_count: 5 }),
      row({ status: 'Completed', meeting_date: '2026-12-20', attendees_count: 7 }),
    ], TODAY);
    expect(out.tiles.map((x) => x.value)).toEqual(['1', '50%', '2', '12']);
    expect(out.findings.map((f) => f.text).join(' ')).toMatch(/waiting on supervisor sign-off/);
    expect(t.check!({}, TODAY).join(' ')).toMatch(/No topic/);
  });
});

describe('safety inspections', () => {
  it('surfaces work stopped and corrective action still unsigned', () => {
    const t = tools('safety-inspections');
    expect(t.actions).toEqual([]);
    const stopped = row({ title: 'Unit 3 walk', status: 'Draft', record_date: '2026-12-20', result: 'Unsafe: Work Stopped', location: 'Unit 3' });
    const out = summarize(t, [stopped, row({ status: 'Signed Off', result: 'Satisfactory' })], TODAY);
    expect(out.tiles.map((x) => x.value)).toEqual(['1', '50%', '0', '1']);
    expect(out.findings[0].text).toMatch(/work was stopped/);
    expect(t.facts!(stopped, TODAY)[0].text).toMatch(/Work stopped/);
    expect(t.check!({ result: 'Corrective Action Needed', corrective_actions: '' }, TODAY).join(' ')).toMatch(/none is written down/);
  });
});

describe('LOTO permits', () => {
  it('flags locks left on from an earlier day and drafts that cannot be signed', () => {
    const t = tools('loto-permits');
    expect(t.actions).toEqual([]);
    const left = row({ title: 'LOTO-1 Conveyor', status: 'Locked Out', record_date: '2026-12-19', lock_number: 'A1', isolation_points: 'MCC-2', authorized_person: 'Sam' });
    const out = summarize(t, [left, row({ status: 'Draft', record_date: '2026-12-20' })], TODAY);
    expect(out.tiles.map((x) => x.value)).toEqual(['1', '1', '0%', '1 day']);
    expect(out.findings.map((f) => f.text).join(' ')).toMatch(/still locked out/);
    expect(out.findings.map((f) => f.text).join(' ')).toMatch(/missing a lock number/);
    expect(t.facts!(left, TODAY)[0].tone).toBe('bad');
  });
});

describe('safety logs', () => {
  it('flags severe, stale and undocumented open incidents', () => {
    const t = tools('safety-logs');
    const bad = row({ title: 'Near miss', status: 'Open', incident_type: 'Near Miss', severity: 'Critical', incident_date: '2026-12-01', notes: '' });
    expect(t.findings!([bad], TODAY).map((f) => f.text).join(' ')).toMatch(/critical severity/);
    expect(t.facts!(bad, TODAY).map((f) => f.text)).toContain('Open over a week');
    expect(t.check!({ incident_type: 'Lost Time', severity: 'High', incident_date: '', notes: '', project_id: '' }, TODAY).length).toBeGreaterThanOrEqual(3);
  });
});

describe('safety integrity guards', () => {
  it('new daily and incident records cannot start already reviewed/resolved', () => {
    expect(parseRecord(getModule('daily-logs')!, { title: 'Day', status: 'Reviewed' }, 'create').ok).toBe(false);
    expect(parseRecord(getModule('safety-logs')!, { title: 'Near miss', status: 'Resolved' }, 'create').ok).toBe(false);
  });
  it('rejects future safety dates and fractional crew', () => {
    expect(parseRecord(getModule('daily-logs')!, { title: 'Day', log_date: '2999-01-01' }, 'create').ok).toBe(false);
    expect(parseRecord(getModule('daily-logs')!, { title: 'Day', crew_count: 2.5 }, 'create').ok).toBe(false);
  });
});

describe('tailgate completion', () => {
  it('supervisor slot waits for an attendee', () => {
    const config = recordConfig('tailgate-logs')!;
    expect(nextSlots(config, []).map((s) => s.key)).toEqual(['attendee']);
    expect(nextSlots(config, [{ slot: 'attendee', name: 'Sam', signature: 'x', signed_at: '2026-12-20' }]).map((s) => s.key)).toContain('supervisor');
  });
  it('attendee signature counts even when cached count lags/null', () => {
    expect(hasAttendeeSignIn([{ slot: 'attendee', name: 'Sam' }], null)).toBe(true);
    expect(hasAttendeeSignIn([], 0)).toBe(false);
    expect(hasAttendeeSignIn(null, '2')).toBe(true);
  });
  it('status derives from signatures and timestamp falls back to legacy at', () => {
    const insp = recordConfig('safety-inspections')!;
    expect(derivedStatus(insp, [{ slot: 'inspector', name: 'Sam', signature: 'x', signed_at: '2026-12-20' }], 'Draft')).toBe('Signed Off');
    expect(signatureTime({ slot: 'attendee', name: 'Sam', signature: 'x', signed_at: undefined as never, at: '2026-12-20T15:00:00Z' } as never)).not.toBe('—');
  });
});

import { CrewEntrySchema, DecideSchema } from '@/lib/timecards';
describe('timecards guards', () => {
  it('rejects duplicate workers, future work and reasonless rejection', () => {
    const entry = { employee_id: null, worker_user_id: null, employee_name: 'Sam', regular_hours: 8, overtime_hours: 0 };
    expect(CrewEntrySchema.safeParse({ work_date: '2026-12-20', project_id: null, job: 'Shop', notes: null, entries: [entry, entry] }).success).toBe(false);
    expect(CrewEntrySchema.safeParse({ work_date: '2999-01-01', project_id: null, job: 'Shop', notes: null, entries: [entry] }).success).toBe(false);
    expect(DecideSchema.safeParse({ ids: ['00000000-0000-4000-8000-000000000001'], action: 'reject', reason: '' }).success).toBe(false);
  });
});

describe('list views derive signed-off state from signatures, not cached columns', () => {
  const sig = (slot: string, name = 'Sam') => ({ slot, name, signature: 'data:image/png;base64,x', signed_at: '2026-12-20T15:00:00Z' });

  it('tailgate tiles count completed + attendees from signatures when status/count lag', () => {
    const out = summarize(tools('tailgate-logs'), [
      row({ status: 'Needs Sign-off', meeting_date: '2026-12-20', attendees_count: 0, signatures: [sig('attendee'), sig('attendee', 'Raj'), sig('supervisor', 'Boss')] }),
      row({ status: 'Needs Sign-off', meeting_date: '2026-12-20', attendees_count: null, signatures: [sig('attendee')] }),
    ], TODAY);
    expect(out.tiles.map((x) => x.value)).toEqual(['1', '50%', '2', '3']);
    expect(out.findings.map((f) => f.text).join(' ')).not.toMatch(/no attendees/);
  });

  it('inspection tiles/facts show Signed Off when cached status still says Draft', () => {
    const signed = row({ title: 'Unit 3 walk', status: 'Draft', record_date: '2026-12-20', result: 'Unsafe: Work Stopped', location: 'Unit 3', signatures: [sig('inspector')] });
    const out = summarize(tools('safety-inspections'), [signed], TODAY);
    expect(out.tiles.map((x) => x.value)).toEqual(['0', '100%', '0', '0']);
    expect(out.findings).toEqual([]);
    expect(tools('safety-inspections').facts!(signed, TODAY).map((f) => f.text)).toContain('Signed off');
  });

  it('tailgate facts name the attendee count and supervisor wait', () => {
    const waiting = row({ status: 'Completed', meeting_date: '2026-12-20', topic: 'FLHA', attendees_count: 9, signatures: [sig('attendee'), sig('attendee', 'Raj')] });
    expect(tools('tailgate-logs').facts!(waiting, TODAY).map((f) => f.text)).toContain('2 attendees signed in — waiting on supervisor');
  });

  it('withDerivedRecordState strips signatures and keeps legacy unsigned rows as stored', () => {
    const done = withDerivedRecordState('tailgate-logs', { status: 'Needs Sign-off', attendees_count: 0, signatures: [sig('attendee'), sig('supervisor', 'Boss')] });
    expect(done).toEqual({ status: 'Completed', attendees_count: 1 });
    const legacy = withDerivedRecordState('tailgate-logs', { status: 'Completed', attendees_count: 6, signatures: [] });
    expect(legacy).toEqual({ status: 'Completed', attendees_count: 6 });
    expect(attendeeCount([sig('attendee'), sig('supervisor', 'Boss')])).toBe(1);
    expect(attendeeCount(null)).toBe(0);
  });
});
