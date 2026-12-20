// Server-side evidence guards for the five resources registers (owned
// equipment, rentals, fleet, maintenance, warehouse). The workflow buttons
// already ask who/where/how much; these stop the generic create/edit form —
// or a stale screen — from saving a record whose status contradicts the
// fields it carries: equipment "On Site" with nowhere recorded, a rental
// "On Rent" with no supplier or rate, a truck "Operational" past its service
// point, work "Complete" with no asset or cost, an odometer running
// backwards. Checked on the stored record merged with the edit, so clearing
// the one field that proves the status is refused too. A legacy record that
// already contradicts itself can still be edited for unrelated fields; the
// guard bites when the status or the proving field is touched. No database
// change: existing columns only.

export const RESOURCE_SLUGS = new Set(['equipment', 'equipment-rentals', 'fleet', 'maintenance', 'warehouse-inventory']);

/** Identity fields that must be unique in the company, or two records are the same thing twice. */
export const DUPLICATE_FIELDS: Record<string, [field: string, label: string][]> = {
  equipment: [
    ['asset_tag', 'Asset tag'],
    ['serial_number', 'Serial number'],
  ],
  fleet: [
    ['unit_number', 'Unit number'],
    ['plate', 'Plate'],
  ],
  'warehouse-inventory': [['sku', 'SKU']],
};

type Row = Record<string, unknown>;

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
// Stored rows can carry numeric columns as strings and dates with a time part,
// depending on the driver; read both the way the list pages do.
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const date = (v: unknown) => {
  const s = v instanceof Date ? v.toISOString() : typeof v === 'string' ? v : '';
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '';
};

export interface GuardError {
  field: string;
  message: string;
}

/**
 * The first contradiction in the record as it would stand after this edit,
 * or null. `current` is the stored row (null on create); `patch` is the
 * parsed create/update/action payload; `today` is the company's date.
 */
export function resourceGuardError(slug: string, patch: Row, current: Row | null, today: string): GuardError | null {
  if (!RESOURCE_SLUGS.has(slug)) return null;
  const row: Row = { ...(current ?? {}), ...patch };
  const status = text(row.status);
  const statusChanged = !current || ('status' in patch && patch.status !== current.status);
  // A rule is checked when creating, when the status moves, or when one of
  // the fields that prove the status is part of this edit.
  const relevant = (...fields: string[]) => !current || statusChanged || fields.some((f) => f in patch);

  switch (slug) {
    case 'equipment': {
      if (status === 'On Site' && relevant('location') && !text(row.location)) {
        return { field: 'location', message: 'Where is it? Equipment on site needs a location, or nobody will find it.' };
      }
      if (status === 'In Repair' && relevant('location') && !text(row.location)) {
        return { field: 'location', message: 'Which shop has it? Equipment in repair needs the shop as its location, or it is lost until it comes back.' };
      }
      return null;
    }
    case 'equipment-rentals': {
      if (status === 'On Rent') {
        if (relevant('supplier') && !text(row.supplier)) {
          return { field: 'supplier', message: 'Who is it rented from? A rental on rent needs its supplier, or the call-off call starts with finding the number.' };
        }
        if (relevant('daily_rate') && !(num(row.daily_rate) ?? 0)) {
          return { field: 'daily_rate', message: 'Enter the daily rate, above $0, so the running cost shows everywhere it should.' };
        }
        // Reopening a returned rental with its old off-rent date still on it
        // would read as past due from the first minute.
        if (statusChanged && current && date(row.off_rent_date) && date(row.off_rent_date) < today && !('off_rent_date' in patch)) {
          return { field: 'off_rent_date', message: 'That off-rent date has passed. Enter the new one for this rental period, or clear it.' };
        }
      }
      if ((status === 'Called Off' || status === 'Returned') && relevant('off_rent_date') && !date(row.off_rent_date)) {
        return { field: 'off_rent_date', message: 'Enter the off-rent date, so the rental cost stops on the right day.' };
      }
      if (status === 'Returned' && relevant('off_rent_date') && date(row.off_rent_date) > today) {
        return { field: 'off_rent_date', message: 'That off-rent date is in the future, so it cannot be returned yet. Call it off instead.' };
      }
      return null;
    }
    case 'fleet': {
      // An odometer only runs one way; a lower reading is a typo that poisons
      // every service figure after it. Correcting a genuinely wrong reading
      // goes through deleting and re-adding, never silently backwards.
      const before = current ? num(current.mileage) : null;
      const after = num(patch.mileage);
      if (before !== null && after !== null && after < before) {
        return { field: 'mileage', message: `The last reading was ${before.toLocaleString('en-CA')} km, so the odometer cannot go backwards. Check the reading.` };
      }
      if (status === 'Operational' && relevant('next_service_date', 'next_service_km', 'mileage')) {
        if (date(row.next_service_date) && date(row.next_service_date) < today) {
          return { field: 'next_service_date', message: 'The service date has passed, so this cannot be Operational. Record the service or mark it Service Due.' };
        }
        const at = num(row.next_service_km);
        const now = num(row.mileage);
        if (at !== null && now !== null && now >= at) {
          return { field: 'next_service_km', message: 'The odometer is at or past the service point, so this cannot be Operational. Record the service or mark it Service Due.' };
        }
      }
      if (status === 'Service Due' && relevant('next_service_date', 'next_service_km') && !date(row.next_service_date) && num(row.next_service_km) === null) {
        return { field: 'next_service_date', message: 'Service due by when? Enter a next service date or kilometres, or nothing will flag it again.' };
      }
      return null;
    }
    case 'maintenance': {
      if (status === 'Complete') {
        if (relevant('asset') && !text(row.asset)) {
          return { field: 'asset', message: 'Which truck or tool was this on? Completed work needs its asset, or the cost adds up against nothing.' };
        }
        if (relevant('cost') && num(row.cost) === null) {
          return { field: 'cost', message: 'Enter what it cost, even if $0, so the year-to-date spend on this asset is real.' };
        }
      }
      // Reopening finished work with its old due date still on it would read
      // as overdue from the first minute.
      if (status === 'Scheduled' && statusChanged && current && date(row.due_date) && date(row.due_date) < today && !('due_date' in patch)) {
        return { field: 'due_date', message: 'That due date has passed. Enter the new date for this round of work.' };
      }
      return null;
    }
    case 'warehouse-inventory': {
      // Stock status is worked out from the count by the database; the only
      // contradiction left is a reorder point with nothing counted against it
      // is fine (never counted is a finding, not a refusal). Identity is
      // guarded by the duplicate-SKU check in the API layer.
      return null;
    }
    default:
      return null;
  }
}
