import { describe, expect, it } from 'vitest';
import { DUPLICATE_FIELDS, resourceGuardError } from '@/lib/resource-guards';

const TODAY = '2026-12-20';
const guard = (slug: string, patch: Record<string, unknown>, current: Record<string, unknown> | null = null) =>
  resourceGuardError(slug, patch, current, TODAY);

describe('owned equipment server guards', () => {
  it('on site and in repair need a location, including clearing it on edit', () => {
    expect(guard('equipment', { status: 'On Site' })?.field).toBe('location');
    expect(guard('equipment', { status: 'In Repair' })?.field).toBe('location');
    expect(guard('equipment', { status: 'On Site', location: 'Job 12' })).toBeNull();
    const onSite = { status: 'On Site', location: 'Job 12' };
    expect(guard('equipment', { location: null }, onSite)?.field).toBe('location');
    expect(guard('equipment', { title: 'Renamed' }, { status: 'On Site', location: null })).toBeNull();
  });
});

describe('equipment rentals server guards', () => {
  it('on rent needs supplier and a rate above $0', () => {
    expect(guard('equipment-rentals', { status: 'On Rent', daily_rate: 450 })?.field).toBe('supplier');
    expect(guard('equipment-rentals', { status: 'On Rent', supplier: 'RentCo' })?.field).toBe('daily_rate');
    expect(guard('equipment-rentals', { status: 'On Rent', supplier: 'RentCo', daily_rate: 0 })?.field).toBe('daily_rate');
    expect(guard('equipment-rentals', { status: 'On Rent', supplier: 'RentCo', daily_rate: 450 })).toBeNull();
    const live = { status: 'On Rent', supplier: 'RentCo', daily_rate: 450 };
    expect(guard('equipment-rentals', { supplier: null }, live)?.field).toBe('supplier');
    expect(guard('equipment-rentals', { notes: 'Called them' }, { status: 'On Rent', supplier: null, daily_rate: null })).toBeNull();
  });
  it('called off and returned need an off-rent date that is not in the future', () => {
    expect(guard('equipment-rentals', { status: 'Called Off' })?.field).toBe('off_rent_date');
    expect(guard('equipment-rentals', { status: 'Returned', off_rent_date: '2026-12-25' })?.field).toBe('off_rent_date');
    expect(guard('equipment-rentals', { status: 'Returned' }, { status: 'Called Off', off_rent_date: '2026-12-19' })).toBeNull();
  });
  it('reopening a returned rental needs a fresh off-rent date', () => {
    const returned = { status: 'Returned', supplier: 'RentCo', daily_rate: 450, off_rent_date: '2026-12-01' };
    expect(guard('equipment-rentals', { status: 'On Rent' }, returned)?.field).toBe('off_rent_date');
    expect(guard('equipment-rentals', { status: 'On Rent', off_rent_date: '2027-01-10' }, returned)).toBeNull();
    expect(guard('equipment-rentals', { status: 'On Rent', off_rent_date: null }, returned)).toBeNull();
  });
});

describe('fleet server guards', () => {
  it('odometer cannot run backwards', () => {
    expect(guard('fleet', { mileage: 90_000 }, { status: 'Operational', mileage: 100_000 })?.field).toBe('mileage');
    expect(guard('fleet', { mileage: 100_000 }, { status: 'Operational', mileage: 100_000 })).toBeNull();
  });
  it('operational cannot contradict a passed service date or point', () => {
    expect(guard('fleet', { status: 'Operational', next_service_date: '2026-12-01' })?.field).toBe('next_service_date');
    expect(guard('fleet', { status: 'Operational', mileage: 120_000, next_service_km: 120_000 })?.field).toBe('next_service_km');
    expect(guard('fleet', { status: 'Operational', mileage: 119_000, next_service_km: 120_000, next_service_date: '2027-03-01' })).toBeNull();
    const due = { status: 'Service Due', next_service_date: '2026-12-01', mileage: 100_000, next_service_km: 130_000 };
    expect(guard('fleet', { status: 'Operational' }, due)?.field).toBe('next_service_date');
    // The Serviced workflow step, with a fresh date, passes merged.
    expect(guard('fleet', { status: 'Operational', mileage: 100_000, next_service_km: 130_000, next_service_date: '2027-06-01' }, due)).toBeNull();
  });
  it('service due needs a date or kilometres to flag it again', () => {
    expect(guard('fleet', { status: 'Service Due' })?.field).toBe('next_service_date');
    expect(guard('fleet', { status: 'Service Due', next_service_km: 120_000 })).toBeNull();
  });
});

describe('maintenance server guards', () => {
  it('complete needs its asset and its cost', () => {
    const open = { status: 'In Progress', asset: 'Unit 14', due_date: '2026-12-19', cost: null };
    expect(guard('maintenance', { status: 'Complete' }, open)?.field).toBe('cost');
    expect(guard('maintenance', { status: 'Complete', cost: 0 }, open)).toBeNull();
    expect(guard('maintenance', { status: 'Complete', cost: 250 }, { ...open, asset: null })?.field).toBe('asset');
  });
  it('reopening finished work needs a fresh due date', () => {
    const done = { status: 'Complete', asset: 'Unit 14', due_date: '2026-11-01', cost: 250 };
    expect(guard('maintenance', { status: 'Scheduled' }, done)?.field).toBe('due_date');
    expect(guard('maintenance', { status: 'Scheduled', due_date: '2027-03-01', cost: null }, done)).toBeNull();
  });
});

describe('warehouse and identity guards', () => {
  it('warehouse counts are findings, not refusals; identity fields are unique-checked', () => {
    expect(guard('warehouse-inventory', { status: 'In Stock', quantity: null, sku: 'EMT-34' })).toBeNull();
    expect(DUPLICATE_FIELDS['warehouse-inventory']).toEqual([['sku', 'SKU']]);
    expect(DUPLICATE_FIELDS.equipment.map(([f]) => f)).toEqual(['asset_tag', 'serial_number']);
    expect(DUPLICATE_FIELDS.fleet.map(([f]) => f)).toEqual(['unit_number', 'plate']);
    expect(guard('hiring', { status: 'Hired' })).toBeNull();
    // Stored rows may carry dates with a time part and numbers as strings.
    expect(guard('equipment-rentals', { status: 'Returned' }, { status: 'Called Off', off_rent_date: '2026-12-19T00:00:00.000Z' })).toBeNull();
    expect(guard('fleet', { status: 'Service Due' }, { status: 'Out of Service', next_service_km: '120000' })).toBeNull();
  });
});
