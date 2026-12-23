// The company price book: a company's own price and labour hours for catalog items and its own items.
// The pure rules live here (validation, CSV in and out, row shape, price-age labels) so the routes
// and the page share them. Nothing here invents a price: a company price is what the company saved,
// and a reference price is a dated retail baseline, never a live supplier quote.
import { z } from 'zod';
import type { CompanyPrice, VendorQuote } from '@/lib/costbook/types';

export const PRICE_BOOK_MAX_ITEMS = 500;
export const PRICE_BOOK_LIST_LIMIT = 5000;
/** The most prices one CSV import may carry (the page sends them in PRICE_BOOK_MAX_ITEMS chunks). */
export const PRICE_CSV_MAX_ITEMS = PRICE_BOOK_MAX_ITEMS * 20;
export const PRICE_CSV_MAX_CHARS = 2_000_000;
/** A company price this far from the regional reference is saved, but flagged: it is usually a typo. */
export const PRICE_DEVIATION_WARN_PCT = 50;
/** Reference prices older than this are labelled aging; older than the stale limit, stale. */
export const REFERENCE_AGING_DAYS = 90;
export const REFERENCE_STALE_DAYS = 180;
/** What a list of saved prices selects. */
export const PRICE_BOOK_COLUMNS = 'item_code, unit_cost, labour_hours, description, unit, category';

const CONTROL = /[\u0000-\u001f\u007f]/;
// An empty description or unit means "clear it" (the route falls back to the catalog wording);
// leaving the field out means "keep what was saved". The two must not collapse into one another.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((v) => !CONTROL.test(v), 'Remove control characters')
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

export const PriceBookItemSchema = z.strictObject({
  // Codes are SKUs: stored upper-case so a typed or imported "nmd90-14-2" still matches the catalog
  // code the takeoff prices by. A leading formula character would run when the book is exported.
  itemCode: z
    .string()
    .trim()
    .min(1, 'Every price needs an item code')
    .max(60, 'Keep item codes under 60 characters')
    .refine((v) => !CONTROL.test(v) && !/^[=+@]/.test(v), 'Item codes cannot start with =, + or @')
    .transform((v) => v.toUpperCase()),
  // Zero is allowed (material the company includes free), but it outranks every other price in a
  // takeoff, so callers surface it as a warning rather than letting it pass silently.
  unitCost: z
    .number({ error: 'Price must be a number' })
    .finite()
    .min(0, 'A price cannot be below zero')
    .max(1_000_000, 'That price is too large')
    .refine((v) => Math.abs(v * 1_000_000 - Math.round(v * 1_000_000)) < 1e-4, 'Keep prices to 6 decimal places'),
  labourHours: z
    .number({ error: 'Labour hours must be a number' })
    .finite()
    .min(0, 'Labour hours cannot be below zero')
    .max(1_000, 'Those labour hours are too large')
    .refine((v) => Math.abs(v * 1_000 - Math.round(v * 1_000)) < 1e-6, 'Keep labour hours to 3 decimal places')
    .nullable()
    .optional(),
  description: optionalText(500),
  unit: optionalText(20),
});
export type PriceBookItem = z.infer<typeof PriceBookItemSchema>;

export interface PriceBookWarning {
  itemCode: string;
  message: string;
}

/** Warnings a saved price should carry with it: a zero price, or one far from the reference. */
export function priceBookWarnings(items: readonly PriceBookItem[], referenceFor?: (itemCode: string) => number | null): PriceBookWarning[] {
  const warnings: PriceBookWarning[] = [];
  for (const item of items) {
    if (item.unitCost === 0) warnings.push({ itemCode: item.itemCode, message: `${item.itemCode} is priced at $0, so estimates will charge nothing for it.` });
    const reference = referenceFor?.(item.itemCode);
    if (reference && reference > 0 && item.unitCost > 0) {
      const deltaPct = (item.unitCost / reference - 1) * 100;
      if (Math.abs(deltaPct) > PRICE_DEVIATION_WARN_PCT)
        warnings.push({
          itemCode: item.itemCode,
          message: `${item.itemCode} is ${Math.abs(Math.round(deltaPct))}% ${deltaPct > 0 ? 'above' : 'below'} the regional reference price. Saved as typed; check for a typo.`,
        });
    }
  }
  return warnings;
}

/**
 * A list of prices, or an object with `items`, up to the cap. Later rows for the same code win,
 * and the codes that were repeated are reported instead of being silently overwritten.
 */
export function parsePriceBookBody(
  body: unknown
): { ok: true; items: PriceBookItem[]; duplicates: string[]; warnings: PriceBookWarning[] } | { ok: false; error: string } {
  const list = Array.isArray(body) ? body : body && typeof body === 'object' && Array.isArray((body as { items?: unknown }).items) ? (body as { items: unknown[] }).items : null;
  if (!list) return { ok: false, error: 'Send a list of prices' };
  if (list.length === 0) return { ok: false, error: 'Send at least one price' };
  if (list.length > PRICE_BOOK_MAX_ITEMS) return { ok: false, error: `Send up to ${PRICE_BOOK_MAX_ITEMS} prices at a time` };
  const items = new Map<string, PriceBookItem>();
  const duplicates: string[] = [];
  for (let n = 0; n < list.length; n++) {
    const parsed = PriceBookItemSchema.safeParse(list[n]);
    if (!parsed.success) return { ok: false, error: `Price ${n + 1}: ${parsed.error.issues[0]?.message ?? 'Some values were not valid'}` };
    if (items.has(parsed.data.itemCode) && !duplicates.includes(parsed.data.itemCode)) duplicates.push(parsed.data.itemCode);
    items.set(parsed.data.itemCode, parsed.data);
  }
  const kept = [...items.values()];
  return { ok: true, items: kept, duplicates, warnings: priceBookWarnings(kept) };
}

interface Row {
  item_code: string;
  unit_cost: number | string;
  labour_hours?: number | string | null;
  description?: string | null;
  unit?: string | null;
}

export function toCompanyPrice(row: Row): CompanyPrice {
  const hours = row.labour_hours === null || row.labour_hours === undefined ? null : Number(row.labour_hours);
  return {
    itemCode: row.item_code,
    unitCost: Number(row.unit_cost),
    labourHours: hours !== null && Number.isFinite(hours) ? hours : null,
    description: row.description || null,
    unit: row.unit || null,
  };
}

/**
 * Saved rows that are safe to price from. A row with no usable price is dropped, never priced at
 * zero by accident; codes are upper-cased and de-duplicated (the last row for a code wins) so a
 * legacy lower-case row still matches the catalog instead of shadowing it.
 */
export function sanitizeCompanyPrices(rows: readonly unknown[]): CompanyPrice[] {
  const byCode = new Map<string, CompanyPrice>();
  for (const raw of rows) {
    const row = raw as (Partial<CompanyPrice> & Partial<Row>) | null;
    if (!row || typeof row !== 'object') continue;
    const code = typeof row.itemCode === 'string' ? row.itemCode : typeof row.item_code === 'string' ? row.item_code : '';
    const itemCode = code.trim().toUpperCase();
    if (!itemCode || itemCode.length > 60 || CONTROL.test(itemCode)) continue;
    const unitCost = Number(row.unitCost ?? row.unit_cost);
    if (!Number.isFinite(unitCost) || unitCost < 0 || unitCost > 1_000_000) continue;
    const rawHours = row.labourHours ?? row.labour_hours;
    const hours = rawHours === null || rawHours === undefined ? null : Number(rawHours);
    byCode.set(itemCode, {
      itemCode,
      unitCost,
      labourHours: hours !== null && Number.isFinite(hours) && hours >= 0 && hours <= 1_000 ? hours : null,
      description: typeof row.description === 'string' && row.description ? row.description.slice(0, 500) : null,
      unit: typeof row.unit === 'string' && row.unit ? row.unit.slice(0, 20) : null,
    });
  }
  return [...byCode.values()];
}

// ---- How old a price is -----------------------------------------------------------------------

export type PriceAgeLevel = 'current' | 'aging' | 'stale' | 'unknown';
export interface PriceAge {
  /** Whole days since the price was checked, or null when the date cannot be read. */
  ageDays: number | null;
  level: PriceAgeLevel;
  /** Plain words for the page, e.g. "checked 2026-11, about 2 months ago". */
  label: string;
}

const DAY_MS = 86_400_000;

/**
 * Age of a dated price. Reference prices carry a month ('YYYY-MM'), supplier prices a day
 * ('YYYY-MM-DD'); a month is aged from its first day, so the label never understates the age.
 * A future date is 'unknown', not fresh: it cannot have been observed yet.
 */
export function priceAge(
  asOf: string | null | undefined,
  now: Date = new Date(),
  limits: { agingDays: number; staleDays: number } = { agingDays: REFERENCE_AGING_DAYS, staleDays: REFERENCE_STALE_DAYS }
): PriceAge {
  const text = typeof asOf === 'string' ? asOf.trim() : '';
  const month = /^(\d{4})-(\d{2})$/.exec(text);
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const parts = month ?? day;
  const stamp = month ? Date.UTC(+month[1], +month[2] - 1, 1) : day ? Date.UTC(+day[1], +day[2] - 1, +day[3]) : NaN;
  // Reject rolled-over dates such as 2026-13 or 2026-02-31 instead of ageing a different month
  const back = Number.isFinite(stamp) ? new Date(stamp) : null;
  const valid = back !== null && parts !== null && back.getUTCFullYear() === +parts[1] && back.getUTCMonth() === +parts[2] - 1 && (!day || back.getUTCDate() === +day[3]);
  if (!valid) return { ageDays: null, level: 'unknown', label: 'date not on file' };
  const ageDays = Math.floor((now.getTime() - stamp) / DAY_MS);
  if (ageDays < 0) return { ageDays: null, level: 'unknown', label: `dated ${text}, which is in the future` };
  const level: PriceAgeLevel = ageDays > limits.staleDays ? 'stale' : ageDays > limits.agingDays ? 'aging' : 'current';
  const ago = ageDays === 0 ? 'today' : ageDays === 1 ? 'yesterday' : ageDays < 60 ? `${ageDays} days ago` : `about ${Math.round(ageDays / 30.44)} months ago`;
  return { ageDays, level, label: `checked ${text}, ${ago}` };
}

/** The stale-price warning for a reference price, or null while it is current enough to quote from. */
export function referenceStaleWarning(asOf: string | null | undefined, now: Date = new Date()): string | null {
  const age = priceAge(asOf, now);
  if (age.level === 'stale') return `This reference price is stale (${age.label}). Confirm the current supplier price before quoting.`;
  if (age.level === 'aging') return `This reference price is aging (${age.label}). Confirm the current supplier price before quoting.`;
  if (age.level === 'unknown') return 'This reference price has no reliable date on file. Confirm the current supplier price before quoting.';
  return null;
}

/** Three missed 14-day syncs, and a supplier price is too old to quote from. */
export const VENDOR_PRICE_MAX_AGE_DAYS = 45;
/** One missed 14-day sync: still usable, but labelled aging. */
export const VENDOR_PRICE_AGING_DAYS = 14;

/** Age of a synced supplier price ('YYYY-MM-DD'), with the vendor stale limits applied. */
export function vendorPriceAge(asOf: string | null | undefined, now: Date = new Date()): PriceAge {
  return priceAge(asOf, now, { agingDays: VENDOR_PRICE_AGING_DAYS, staleDays: VENDOR_PRICE_MAX_AGE_DAYS });
}

/**
 * Supplier quotes safe to price from, for the browser hook that receives them over the wire.
 * Anything malformed, future-dated, or past the stale limit is dropped so the reference price
 * stands instead; one quote per item, the newest kept.
 */
export function sanitizeVendorQuotes(input: unknown, now: Date = new Date()): VendorQuote[] {
  if (!Array.isArray(input)) return [];
  const byCode = new Map<string, VendorQuote>();
  for (const raw of input.slice(0, 2000)) {
    const row = raw as Partial<VendorQuote> | null;
    if (!row || typeof row !== 'object') continue;
    const itemCode = typeof row.itemCode === 'string' ? row.itemCode.trim() : '';
    const unitCost = Number(row.unitCost);
    const asOf = typeof row.asOf === 'string' ? row.asOf.trim() : '';
    if (!itemCode || itemCode.length > 60 || !Number.isFinite(unitCost) || unitCost <= 0 || unitCost > 1_000_000) continue;
    const age = vendorPriceAge(asOf, now);
    if (age.ageDays === null || age.level === 'stale') continue;
    const kept = byCode.get(itemCode);
    if (!kept || asOf > kept.asOf) byCode.set(itemCode, { itemCode, unitCost: Math.round(unitCost * 10_000) / 10_000, asOf });
  }
  return [...byCode.values()];
}

// ---- CSV: code,unit_cost[,labour_hours] -------------------------------------------------------

function splitCsvLineChecked(line: string): { cells: string[]; error: string | null } {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let n = 0; n < line.length; n++) {
    const ch = line[n];
    if (quoted) {
      if (ch === '"' && line[n + 1] === '"') {
        cur += '"';
        n++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"' && cur.trim() === '') {
      quoted = true;
      cur = '';
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return { cells: out.map((c) => c.trim()), error: quoted ? 'a quoted value is never closed' : null };
}

/** Splits one CSV line, honouring "quoted, commas" and "" inside quotes. */
export function splitCsvLine(line: string): string[] {
  return splitCsvLineChecked(line).cells;
}

// Money as a spreadsheet writes it: 2.35, $2.35, or 1,234.56 with proper thousands groups.
// "3,10" is refused rather than read as 310, and "$" alone is refused rather than read as $0.
const MONEY = /^\$?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,4})?$/;
const DECIMAL = /^\d+(?:\.\d{1,3})?$/;

const HEADER_CODE = /^(item_?code|code|sku)$/i;
const HEADER_COST = /^(unit_?cost|cost|price)$/i;

/**
 * Reads pasted or uploaded CSV. A header row is optional; every problem line is named, and a
 * repeated code is a problem line too, so an import never silently keeps one of two prices.
 * Zero prices import, with a warning, so an exported book can be imported back unchanged.
 */
export function parsePriceCsv(text: string): { items: PriceBookItem[]; errors: string[]; warnings: PriceBookWarning[] } {
  const items = new Map<string, PriceBookItem>();
  const seenAt = new Map<string, number>();
  const errors: string[] = [];
  if (typeof text !== 'string' || text.length > PRICE_CSV_MAX_CHARS) return { items: [], errors: ['That file is too large. Import it in smaller files.'], warnings: [] };
  if (text.includes('\u0000')) return { items: [], errors: ['That does not look like a CSV file. Export it as CSV and try again.'], warnings: [] };
  const lines = text.replace(/^\ufeff/, '').split(/\r\n|\r|\n/);
  let headerChecked = false;
  lines.forEach((raw, index) => {
    if (!raw.trim()) return;
    const where = `Line ${index + 1}`;
    const { cells, error } = splitCsvLineChecked(raw);
    if (error) return void errors.push(`${where}: ${error}`);
    if (!headerChecked) {
      headerChecked = true;
      if (HEADER_CODE.test(cells[0] ?? '')) {
        if (cells[1] !== undefined && cells[1] !== '' && !HEADER_COST.test(cells[1])) errors.push(`${where}: the second column should be unit_cost`);
        return;
      }
    }
    if (cells.length < 2 || cells.length > 3) return void errors.push(`${where}: use code,unit_cost or code,unit_cost,labour_hours`);
    if (!MONEY.test(cells[1])) return void errors.push(`${where}: ${/^-/.test(cells[1]) ? 'A price cannot be below zero' : 'unit_cost must be a price like 2.35 or 1,234.56'}`);
    if (cells[2] !== undefined && cells[2] !== '' && !DECIMAL.test(cells[2])) return void errors.push(`${where}: labour_hours must be a number like 0.025`);
    const parsed = PriceBookItemSchema.safeParse({
      itemCode: cells[0],
      unitCost: Number(cells[1].replace(/^\$/, '').replace(/,/g, '')),
      labourHours: cells[2] === undefined || cells[2] === '' ? null : Number(cells[2]),
    });
    if (!parsed.success) return void errors.push(`${where}: ${parsed.error.issues[0]?.message ?? 'not valid'}`);
    const first = seenAt.get(parsed.data.itemCode);
    if (first !== undefined) return void errors.push(`${where}: ${parsed.data.itemCode} is already on line ${first}. Keep one price per code.`);
    seenAt.set(parsed.data.itemCode, index + 1);
    items.set(parsed.data.itemCode, parsed.data);
  });
  if (items.size > PRICE_CSV_MAX_ITEMS) errors.push('That file is too large. Import it in smaller files.');
  const kept = [...items.values()];
  return { items: kept, errors: errors.slice(0, 50), warnings: priceBookWarnings(kept) };
}

function csvCell(v: string | number | null | undefined): string {
  const s = v === null || v === undefined ? '' : String(v);
  // A cell that starts like a formula would run in a spreadsheet: prefix it
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The price book as CSV, in the same shape the importer reads. Unusable rows are left out. */
export function priceBookCsv(prices: readonly CompanyPrice[]): string {
  const rows = sanitizeCompanyPrices(prices).sort((a, b) => a.itemCode.localeCompare(b.itemCode));
  return ['code,unit_cost,labour_hours', ...rows.map((p) => [csvCell(p.itemCode), csvCell(p.unitCost), csvCell(p.labourHours)].join(','))].join('\n') + '\n';
}
