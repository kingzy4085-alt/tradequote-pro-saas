// Resources depth: hiring, equipment, rentals, fleet, maintenance and warehouse findings,
// facts, actions and calculators added on top of the generic module tools.
import { describe, expect, it } from 'vitest';
import { getModule } from '@/lib/modules';
import { getModuleTools, runAction, summarize, type ToolRow } from '@/lib/module-tools';
import { rentalSoFar } from '@/lib/module-tools/resources';
import { AUTOMATION_RULES } from '@/lib/alerts';
import { parseRecord } from '@/lib/validation';

const TODAY = '2026-12-20';
const row = (extra: Record<string, unknown>): ToolRow =>
  ({ id: '00000000-0000-4000-8000-000000000001', title: 'Sample', status: '', notes: null, ...extra }) as ToolRow;
const tools = (slug: string) => getModuleTools(slug)!;
const patchOf = (out: ReturnType<typeof runAction>) => ('patch' in out ? out.patch : out);
const factText = (slug: string, r: ToolRow) => (tools(slug).facts?.(r, TODAY) ?? []).map((f) => f.text).join(' | ');

describe('hiring', () => {
  it('stale clock runs from the logged step, not updated_at', () => {
    const r = row({ status: 'Interview', phone: '306-555-0100', created_at: '2026-12-01', updated_at: '2026-12-20', notes: '2026-12-05: Interview 2026-12-07 with Sam' });
    expect(factText('hiring', r)).toContain('Interview was 13 days ago');
    expect(factText('hiring', r)).toContain('No news for 15 days');
  });
  it('findings flag duplicates, stale and unreachable; check warns; reopen works', () => {
    const rows = [
      row({ id: 'a', status: 'Applied', email: 'x@example.com', created_at: '2026-12-01' }),
      row({ id: 'b', status: 'Applied', email: 'X@example.com', created_at: '2026-12-19' }),
      row({ id: 'c', status: 'Offer', created_at: '2026-12-19' }),
    ];
    const text = summarize(tools('hiring'), rows, TODAY).findings.map((f) => f.text).join(' | ');
    expect(text).toContain('Same email twice');
    expect(text).toContain('no news for over a week');
    expect(text).toContain('no phone or email');
    expect(tools('hiring').check?.({ status: 'Applied' }, TODAY).join(' ')).toContain('No phone or email');
    const out = patchOf(runAction(tools('hiring'), 'reopen', row({ status: 'Declined' }), {}, TODAY));
    expect(out).toMatchObject({ status: 'Applied' });
  });
  it('calculator prices the hire', () => {
    const out = tools('hiring').calculator!.run({ wage: '40', hours: '40', burden: '25', weeks: '50' }, TODAY);
    expect(typeof out).not.toBe('string');
    if (typeof out !== 'string') expect(out.lines).toContainEqual(['First year', '$100,000.00']);
  });
});

describe('owned equipment', () => {
  it('due-back, repair age, findings, check and restore', () => {
    const late = row({ status: 'On Site', asset_tag: 'EQ-1', location: 'Site A', notes: '2026-12-01: To Site A with Jo. due back 2026-12-18' });
    expect(factText('equipment', late)).toContain('Due back 2 days ago');
    const repair = row({ status: 'In Repair', asset_tag: 'EQ-2', notes: '2026-12-10: To shop for repair: motor' });
    expect(factText('equipment', repair)).toContain('In repair 10 days');
    const findings = summarize(tools('equipment'), [late, row({ id: 'b', status: 'In Yard' })], TODAY).findings.map((f) => f.text).join(' | ');
    expect(findings).toContain('past the day it was due back');
    expect(findings).toContain('no asset tag');
    expect(tools('equipment').check?.({ status: 'On Site' }, TODAY).join(' ')).toContain('No asset tag');
    expect(patchOf(runAction(tools('equipment'), 'restore', row({ status: 'Retired' }), {}, TODAY))).toMatchObject({ status: 'In Yard', location: 'Yard' });
    const sent = patchOf(runAction(tools('equipment'), 'send', row({ status: 'In Yard', asset_tag: 'EQ-3' }), { where: 'Site B', who: 'Jo', when: '2026-12-24' }, TODAY));
    expect(JSON.stringify(sent)).toContain('due back 2026-12-24');
  });
});

describe('equipment rentals', () => {
  it('running cost counts from the logged start date', () => {
    const r = row({ status: 'On Rent', daily_rate: 100, created_at: '2026-12-19', notes: '2026-12-19: On rent from 2026-12-10' });
    expect(rentalSoFar(r, TODAY)).toEqual({ days: 11, cost: 1100 });
  });
  it('called-off waiting, past-off-rent burn, checks and start-date action', () => {
    const waiting = row({ status: 'Called Off', notes: '2026-12-15: Called off 2026-12-15, confirmation C1' });
    expect(factText('equipment-rentals', waiting)).toContain('Waiting for pickup 5 days');
    const late = row({ id: 'b', status: 'On Rent', daily_rate: 250, off_rent_date: '2026-12-18', supplier: 'RentCo', project_id: 'p' });
    const findings = summarize(tools('equipment-rentals'), [late], TODAY).findings.map((f) => f.text).join(' | ');
    expect(findings).toContain('still costing $250.00 a day');
    expect(tools('equipment-rentals').check?.({ status: 'On Rent' }, TODAY).join(' ')).toContain('No supplier');
    const out = runAction(tools('equipment-rentals'), 'startdate', row({ status: 'On Rent' }), { when: '2026-12-25' }, TODAY);
    expect(out).toMatchObject({ error: expect.stringContaining('future') });
  });
  it('calculator adds delivery and waiver to the all-in rate', () => {
    const out = tools('equipment-rentals').calculator!.run({ days: '7', day: '100', week: '500', month: '0', delivery: '100', waiver: '10' }, TODAY);
    expect(typeof out).not.toBe('string');
    if (typeof out !== 'string') {
      expect(out.lines).toContainEqual(['All-in cost', '$650.00']);
      expect(out.fill?.daily_rate).toBe('92.86');
    }
  });
});

describe('fleet', () => {
  it('date and km facts, tile excludes out-of-service, serviced keeps date, back-on-road rechecks', () => {
    const due = row({ status: 'Operational', unit_number: '14', mileage: 99_700, next_service_km: 100_000, next_service_date: '2026-12-18' });
    expect(factText('fleet', due)).toContain('300 km to service');
    expect(factText('fleet', due)).toContain('Service date passed 2 days ago');
    const tiles = summarize(tools('fleet'), [due, row({ id: 'b', status: 'Out of Service', next_service_date: '2026-12-25' })], TODAY).tiles;
    expect(tiles.find((t) => t.label === 'Service in 30 days')?.value).toBe('0');
    expect(tiles.find((t) => t.label === 'Service in 30 days')?.caption).toContain('already past');
    const serviced = patchOf(runAction(tools('fleet'), 'serviced', row({ status: 'Service Due', mileage: 50_000, next_service_date: '2027-01-15' }), { km: '50000', next: '55000', when: '', what: '' }, TODAY));
    expect(serviced).not.toHaveProperty('next_service_date');
    expect(patchOf(runAction(tools('fleet'), 'up', row({ status: 'Out of Service', mileage: 100_100, next_service_km: 100_000 }), {}, TODAY))).toMatchObject({ status: 'Service Due' });
    expect(patchOf(runAction(tools('fleet'), 'up', row({ status: 'Out of Service', mileage: 10, next_service_km: 100_000 }), {}, TODAY))).toMatchObject({ status: 'Operational' });
    expect(tools('fleet').check?.({ status: 'Operational', mileage: 100, next_service_km: 90 }, TODAY).join(' ')).toContain('behind the odometer');
  });
  it('has service alerts by date and kilometres', () => {
    const keys = AUTOMATION_RULES.map((r) => r.key);
    expect(keys).toContain('fleet.service_date');
    expect(keys).toContain('fleet.service_km');
    expect(AUTOMATION_RULES.find((r) => r.key === 'maintenance.due')?.statuses).toContain('In Progress');
  });
});

describe('maintenance', () => {
  it('in-progress overdue counts, asset case merges, schedule again recurs', () => {
    const rows = [
      row({ id: 'a', status: 'In Progress', asset: 'Unit 14', due_date: '2026-12-18' }),
      row({ id: 'b', status: 'Complete', asset: 'Unit 14', cost: 500, due_date: '2026-11-01' }),
      row({ id: 'c', status: 'Complete', asset: 'unit  14', cost: 700, due_date: '2026-11-20' }),
    ];
    const out = summarize(tools('maintenance'), rows, TODAY);
    expect(out.tiles.find((t) => t.label === 'Overdue')?.value).toBe('1');
    expect(out.findings.map((f) => f.text).join(' | ')).toContain('Unit 14 has cost the most: $1,200.00 over 2 jobs');
    expect(factText('maintenance', rows[0])).toContain('Overdue by 2 days');
    expect(patchOf(runAction(tools('maintenance'), 'again', row({ status: 'Complete', cost: 500 }), { when: '2027-03-20' }, TODAY))).toMatchObject({ status: 'Scheduled', due_date: '2027-03-20', cost: null });
  });
});

describe('warehouse', () => {
  it('low/out facts give order quantity, check warns, calculator orders up to cover', () => {
    expect(factText('warehouse-inventory', row({ status: 'Low', quantity: 2, reorder_point: 5 }))).toContain('order at least 4');
    expect(factText('warehouse-inventory', row({ status: 'Out of Stock', quantity: 0, reorder_point: 5 }))).toContain('order at least 6');
    expect(tools('warehouse-inventory').check?.({ status: 'In Stock' }, TODAY).join(' ')).toContain('No SKU');
    const out = tools('warehouse-inventory').calculator!.run({ use: '10', lead: '7', spare: '1', cover: '4' }, TODAY);
    expect(typeof out).not.toBe('string');
    if (typeof out !== 'string') {
      expect(out.lines).toContainEqual(['Reorder at', '20']);
      expect(out.lines).toContainEqual(['Order up to', '40']);
    }
  });
  it('negative quantity, mileage, cost and daily rate are refused', () => {
    for (const [slug, field] of [['warehouse-inventory', 'quantity'], ['fleet', 'mileage'], ['maintenance', 'cost'], ['equipment-rentals', 'daily_rate']] as const) {
      const mod = getModule(slug)!;
      const parsed = parseRecord(mod, { title: 'X', status: mod.statuses[0], [field]: -1 }, 'create');
      expect(parsed.ok, `${slug}.${field}`).toBe(false);
    }
  });
});
