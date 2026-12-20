// Resources maximum-depth lane D: hiring, owned equipment, rentals, fleet,
// maintenance and warehouse guards, facts, findings, links and calculators.
import { describe, expect, it } from 'vitest';
import { getModule } from '@/lib/modules';
import { getModuleTools, runAction, summarize, type ToolRow } from '@/lib/module-tools';
import { relatedLinksFor } from '@/lib/related-links';
import { parseRecord } from '@/lib/validation';

const TODAY = '2026-12-20';
const row = (extra: Record<string, unknown>): ToolRow =>
  ({ id: '00000000-0000-4000-8000-000000000001', title: 'Sample', status: '', notes: null, ...extra }) as ToolRow;
const tools = (slug: string) => getModuleTools(slug)!;
const factText = (slug: string, r: ToolRow) => (tools(slug).facts?.(r, TODAY) ?? []).map((f) => f.text).join(' | ');
const findingText = (slug: string, rows: ToolRow[]) => summarize(tools(slug), rows, TODAY).findings.map((f) => f.text).join(' | ');
const err = (slug: string, id: string, r: ToolRow, answers: Record<string, string> = {}) => {
  const out = runAction(tools(slug), id, r, answers, TODAY);
  return 'error' in out ? out.error : '';
};
const patch = (slug: string, id: string, r: ToolRow, answers: Record<string, string> = {}) => {
  const out = runAction(tools(slug), id, r, answers, TODAY);
  if (!('patch' in out)) throw new Error(out.error);
  return out.patch;
};

describe('hiring depth', () => {
  const candidate = row({ status: 'Interview', position: '4th-year apprentice', phone: '306-555-0100' });
  it('interview and offer refuse past dates, $0 wage, and unreachable candidates', () => {
    expect(err('hiring', 'interview', row({ status: 'Applied', phone: '306-555-0100' }), { when: '2026-12-19', who: 'Sam' })).toContain('passed');
    expect(err('hiring', 'interview', row({ status: 'Applied' }), { when: '2026-12-22', who: 'Sam' })).toContain('No phone or email');
    expect(err('hiring', 'offer', candidate, { wage: '0', when: '2027-01-05' })).toContain('above $0');
    expect(err('hiring', 'offer', candidate, { wage: '38', when: '2026-12-19' })).toContain('passed');
    expect(err('hiring', 'offer', row({ status: 'Interview', phone: '306-555-0100' }), { wage: '38', when: '2027-01-05' })).toContain('No position');
    expect(patch('hiring', 'offer', candidate, { wage: '38', when: '2027-01-05' })).toMatchObject({ status: 'Offer' });
  });
  it('start-date facts and findings for offers and hires', () => {
    const offer = row({ status: 'Offer', phone: '306-555-0100', notes: '2026-12-10: Offered $38.00/h, start 2026-12-18' });
    expect(factText('hiring', offer)).toContain('Start date was 2 days ago');
    expect(findingText('hiring', [offer])).toContain('start date already past');
    const hired = row({ status: 'Hired', title: 'Tessa', notes: '2026-12-10: Offered $38.00/h, start 2026-12-24' });
    expect(factText('hiring', hired)).toContain('Starts in 4 days');
    expect(findingText('hiring', [hired])).toContain('Starting within a week');
  });
  it('contact update validates email; calculator refuses $0 wage', () => {
    expect(err('hiring', 'contact', row({ status: 'Applied' }), { email: 'nope' })).toContain('does not look right');
    expect(patch('hiring', 'contact', row({ status: 'Applied' }), { phone: '306-555-0111' })).toMatchObject({ phone: '306-555-0111' });
    expect(tools('hiring').calculator!.run({ wage: '0', hours: '40', burden: '25', weeks: '50' }, TODAY)).toContain('above $0');
  });
});

describe('owned equipment depth', () => {
  it('send and repair refuse past dates; expected-back is recorded and flagged', () => {
    expect(err('equipment', 'send', row({ status: 'In Yard' }), { where: 'Site B', who: 'Jo', when: '2026-12-19' })).toContain('passed');
    expect(err('equipment', 'repair', row({ status: 'In Yard' }), { who: 'Shop', what: 'Motor', when: '2026-12-19' })).toContain('passed');
    const sent = patch('equipment', 'repair', row({ status: 'In Yard' }), { who: 'Shop', what: 'Motor', when: '2026-12-24' });
    expect(JSON.stringify(sent)).toContain('expected back 2026-12-24');
    const late = row({ status: 'In Repair', asset_tag: 'EQ-9', serial_number: 'S1', notes: '2026-12-01: To Shop for repair: motor. expected back 2026-12-18' });
    expect(factText('equipment', late)).toContain('Shop said back 2 days ago');
    expect(findingText('equipment', [late])).toContain('in repair over two weeks');
  });
  it('long-out with no due date is found; calculator refuses resale above price', () => {
    const out = row({ status: 'On Site', asset_tag: 'EQ-2', location: 'Site A', serial_number: 'S2', notes: '2026-11-01: To Site A with Jo' });
    expect(findingText('equipment', [out])).toContain('out over 30 days');
    expect(tools('equipment').calculator!.run({ price: '1000', resale: '2000', years: '5', upkeep: '0', days: '20', rent: '100' }, TODAY)).toContain('above the purchase price');
  });
});

describe('equipment rentals depth', () => {
  it('call-off and return refuse future dates; return cannot predate the start', () => {
    expect(err('equipment-rentals', 'calloff', row({ status: 'On Rent' }), { when: '2026-12-21', ref: 'C1' })).toContain('future');
    expect(err('equipment-rentals', 'returned', row({ status: 'Called Off' }), { when: '2026-12-21', what: '' })).toContain('future');
    const started = row({ status: 'On Rent', notes: '2026-12-15: On rent from 2026-12-15' });
    expect(err('equipment-rentals', 'returned', started, { when: '2026-12-14', what: '' })).toContain('cannot have come back');
    expect(err('equipment-rentals', 'extend', row({ status: 'On Rent', off_rent_date: '2026-12-27' }), { when: '2026-12-27' })).toContain('already off-rent');
    expect(patch('equipment-rentals', 'extend', row({ status: 'On Rent', off_rent_date: '2026-12-27' }), { when: '2027-01-03' })).toMatchObject({ off_rent_date: '2027-01-03' });
  });
  it('findings flag stale pickup, no project and no rate; check flags past off-rent', () => {
    const rows = [
      row({ id: 'a', status: 'Called Off', notes: '2026-12-15: Called off 2026-12-15, confirmation C1' }),
      row({ id: 'b', status: 'On Rent', off_rent_date: '2027-01-10' }),
    ];
    const text = findingText('equipment-rentals', rows);
    expect(text).toContain('waited over 3 days for pickup');
    expect(text).toContain('no project');
    expect(text).toContain('no daily rate');
    expect(tools('equipment-rentals').check?.({ status: 'On Rent', off_rent_date: '2026-12-18', supplier: 'RentCo', daily_rate: 100, project_id: 'p' }, TODAY).join(' ')).toContain('off-rent date has passed');
    expect(tools('equipment-rentals').calculator!.run({ days: '7', day: '100', week: '0', month: '0', delivery: '0', waiver: '150' }, TODAY)).toContain('over 100%');
  });
  it('server refuses a $0 daily rate on a new on-rent rental', () => {
    const mod = getModule('equipment-rentals')!;
    expect(parseRecord(mod, { title: 'Lift', status: 'On Rent', daily_rate: 0 }, 'create').ok).toBe(false);
    expect(parseRecord(mod, { title: 'Lift', status: 'On Rent', daily_rate: 250 }, 'create').ok).toBe(true);
  });
});

describe('fleet depth', () => {
  it('serviced refuses a past next date; odometer is whole km', () => {
    const truck = row({ status: 'Service Due', mileage: 50_000 });
    // Recording a past service below today's odometer never winds it back.
    expect(patch('fleet', 'serviced', truck, { km: '49000', next: '55000', when: '', what: '' })).toMatchObject({ mileage: 50_000 });
    expect(err('fleet', 'serviced', truck, { km: '50000', next: '55000', when: '2026-12-20', what: '' })).toContain('after today');
    expect(err('fleet', 'odometer', truck, { km: '50000.5' })).toContain('whole kilometres');
    expect(patch('fleet', 'serviced', truck, { km: '50000', next: '55000', when: '2027-03-20', what: 'Oil' })).toMatchObject({ status: 'Operational', mileage: 50_000, next_service_km: 55_000, next_service_date: '2027-03-20' });
  });
  it('out-of-service age, missing trigger and missing ID surface', () => {
    const down = row({ status: 'Out of Service', unit_number: '14', notes: '2026-12-01: Out of service: transmission' });
    expect(factText('fleet', down)).toContain('Off the road 19 days');
    expect(findingText('fleet', [down, row({ id: 'b', status: 'Operational' })])).toContain('out of service over two weeks');
    expect(factText('fleet', row({ status: 'Operational' }))).toContain('No service date or km set');
    expect(factText('fleet', row({ status: 'Operational' }))).toContain('No unit # or plate');
    expect(tools('fleet').calculator!.run({ km: '100', trips: '1', litres: '200', fuel: '1.60', wear: '0' }, TODAY)).toContain('100 L/100 km');
  });
  it('server refuses fractional odometer readings', () => {
    const mod = getModule('fleet')!;
    expect(parseRecord(mod, { title: 'Truck', status: 'Operational', mileage: 100.5 }, 'create').ok).toBe(false);
    expect(parseRecord(mod, { title: 'Truck', status: 'Operational', mileage: 100 }, 'create').ok).toBe(true);
  });
});

describe('maintenance depth', () => {
  it('move refuses past dates; reopen undoes a mistaken complete; complete shows cost', () => {
    expect(err('maintenance', 'move', row({ status: 'Scheduled', due_date: '2026-12-22' }), { when: '2026-12-19' })).toContain('passed');
    expect(patch('maintenance', 'reopen', row({ status: 'Complete', cost: 500 }), {})).toMatchObject({ status: 'Scheduled' });
    const done = row({ status: 'Complete', asset: 'Unit 14', cost: 500, notes: '2026-12-18: Complete, $500.00. Oil' });
    expect(factText('maintenance', done)).toContain('Completed 2026-12-18');
    expect(factText('maintenance', done)).toContain('$500.00');
  });
  it('findings flag duplicate open work, no asset and no due date', () => {
    const rows = [
      row({ id: 'a', status: 'Scheduled', title: 'Oil change', asset: 'Unit 14', due_date: '2026-12-22' }),
      row({ id: 'b', status: 'In Progress', title: 'oil change', asset: 'unit 14', due_date: '2026-12-22' }),
      row({ id: 'c', status: 'Scheduled', title: 'Brakes' }),
    ];
    const text = findingText('maintenance', rows);
    expect(text).toContain('Same work open twice');
    expect(text).toContain('no asset named');
    expect(text).toContain('no due date');
    expect(tools('maintenance').calculator!.run({ repair: '0', spent: '0', worth: '5000', replace: '20000' }, TODAY)).toContain('above $0');
  });
});

describe('warehouse depth', () => {
  it('write-off and reorder-point actions guard quantity', () => {
    const item = row({ status: 'In Stock', quantity: 10, reorder_point: 2, sku: 'EMT-34', bin: 'A1' });
    expect(err('warehouse-inventory', 'writeoff', item, { count: '11', what: 'Damaged' })).toContain('Only 10 on hand');
    expect(patch('warehouse-inventory', 'writeoff', item, { count: '3', what: 'Damaged' })).toMatchObject({ quantity: 7 });
    expect(patch('warehouse-inventory', 'reorder', item, { point: '5' })).toMatchObject({ reorder_point: 5 });
  });
  it('never-counted, no-bin and no-SKU surface in facts, findings and check', () => {
    expect(factText('warehouse-inventory', row({ status: 'In Stock', quantity: null }))).toContain('Never counted');
    expect(factText('warehouse-inventory', row({ status: 'In Stock', quantity: 10, reorder_point: 2 }))).toContain('No bin');
    const text = findingText('warehouse-inventory', [row({ status: 'In Stock', quantity: null })]);
    expect(text).toContain('never been counted');
    expect(text).toContain('no bin');
    expect(text).toContain('no SKU');
    expect(tools('warehouse-inventory').check?.({ status: 'In Stock', sku: 'X', bin: 'A1', reorder_point: 2 }, TODAY).join(' ')).toContain('Never counted');
    expect(tools('warehouse-inventory').calculator!.run({ use: '0', lead: '7', spare: '1', cover: '4' }, TODAY)).toContain('above zero');
  });
});

describe('resources related links', () => {
  it('each module links onward from what the record carries', () => {
    const labels = (slug: string, r: Record<string, unknown>) => relatedLinksFor(slug, r).map((l) => l.label);
    expect(labels('hiring', { title: 'Tessa Nguyen', position: 'Apprentice' })).toContain('Employee record');
    expect(labels('equipment', { title: 'Cable puller', asset_tag: 'EQ-1' })).toContain('Rentals like it');
    expect(labels('equipment-rentals', { title: 'Boom lift', supplier: 'RentCo' })).toContain('Bills from them');
    expect(labels('fleet', { title: 'F-350', unit_number: '14', plate: 'ABC-123' })).toContain('Maintenance by plate');
    expect(labels('maintenance', { title: 'Oil change', asset: 'Unit 14' })).toContain('Parts on POs');
    expect(labels('warehouse-inventory', { title: 'EMT connector', sku: 'EMT-34' })).toContain('Bills for it');
  });
});
