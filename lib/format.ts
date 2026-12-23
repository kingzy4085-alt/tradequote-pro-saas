// The one place en-CA display formatting lives: CAD money, numbers, percents,
// dates in the company's time zone, phone numbers, postal codes, plurals.
// Import from here instead of building another Intl formatter at a call site —
// the duplicates that grew up around the app disagreed on negative zero,
// null-as-$0.00, and which calendar day an evening timestamp belongs to.
// Rules and the call sites still to migrate: docs/formatting.md.
import type { FieldType } from './modules';
import { provinceTimeZone, type ProvinceCode } from './provinces';

export const FORMAT_LOCALE = 'en-CA';
export const EMPTY = '—';

const cad = new Intl.NumberFormat(FORMAT_LOCALE, { style: 'currency', currency: 'CAD' });
const cadWhole = new Intl.NumberFormat(FORMAT_LOCALE, { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });
const cadAccounting = new Intl.NumberFormat(FORMAT_LOCALE, { style: 'currency', currency: 'CAD', currencySign: 'accounting' });

/**
 * A finite number from a number or a plain numeric string ("1234.50", "1,234.50"
 * as PostgREST returns numeric columns), else null. Deliberately stricter than
 * Number(): null, "", "  ", true, [], and "0x10" are not amounts, and treating
 * them as 0 or 1 put $0.00 on records that simply had no value.
 */
export function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const text = value.trim().replace(/,/g, '');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

/**
 * Rounds half away from zero on the decimal value — the way Postgres rounds
 * numeric, and the way lib/billing-math.ts cents() rounds — so a displayed
 * amount always matches the stored one. Intl alone would print "-$0.00" for
 * -0.001 and can disagree at exact half-cents; pre-rounding fixes both.
 * Returns NaN for a non-numeric value.
 */
export function roundHalfAwayFromZero(value: unknown, places = 2): number {
  const x = toFiniteNumber(value);
  if (x === null) return NaN;
  const dp = Math.min(10, Math.max(0, Math.trunc(places) || 0));
  // 15 significant digits clears binary noise such as 1.1 * 1.1 = 1.2100000000000002
  const abs = Number(Math.abs(x).toPrecision(15));
  const rounded = Number(`${Math.round(Number(`${abs.toFixed(dp + 6)}e${dp}`))}e-${dp}`);
  return x < 0 && rounded !== 0 ? -rounded : rounded;
}

export interface MoneyOptions {
  /** No cents: "$299" for plan prices and headline figures. Still rounds half away from zero. */
  whole?: boolean;
  /** Credits in parentheses: "($1,234.50)" instead of "-$1,234.50". */
  accounting?: boolean;
  /** Show "—" instead of "$0.00" (summary tables where zero means nothing happened). */
  dashForZero?: boolean;
}

/** CAD for display: "$1,234.50", "-$1,234.50", "$0.00". Missing or junk values are "—", never "$0.00". */
export function formatMoney(value: unknown, options: MoneyOptions = {}): string {
  const n = toFiniteNumber(value);
  if (n === null) return EMPTY;
  const rounded = roundHalfAwayFromZero(n, options.whole ? 0 : 2);
  if (rounded === 0 && options.dashForZero) return EMPTY;
  const formatter = options.whole ? cadWhole : options.accounting ? cadAccounting : cad;
  return formatter.format(rounded);
}

/**
 * An amount someone typed or pasted — "$1,234.50", "1 234.50", "(250.00)" for a
 * credit, "299 CAD", "-42" — as a number rounded to cents, else null.
 * Rejects anything with letters or a second decimal point rather than guessing.
 */
export function parseMoneyInput(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? roundHalfAwayFromZero(value) : null;
  if (typeof value !== 'string') return null;
  let text = value.trim().replace(/\u00a0/g, ' ');
  if (!text) return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1).trim();
  }
  text = text.replace(/^(cad|ca\$|\$)\s*/i, '').replace(/\s*(cad|ca\$|\$)$/i, '');
  if (/[+-]$/.test(text)) {
    negative = negative || text.endsWith('-');
    text = text.slice(0, -1).trim();
  }
  if (/^[+-]/.test(text)) {
    negative = negative || text.startsWith('-');
    text = text.slice(1).trim();
  }
  const n = toFiniteNumber(text.replace(/[\s,]/g, ''));
  if (n === null) return null;
  const rounded = roundHalfAwayFromZero(Math.abs(n));
  return negative && rounded !== 0 ? -rounded : rounded;
}

export interface NumberOptions {
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
}

/** en-CA grouping with at most 2 decimals by default: "1,234.5". Missing or junk is "—". */
export function formatNumber(value: unknown, options: NumberOptions = {}): string {
  const n = toFiniteNumber(value);
  if (n === null) return EMPTY;
  const maximumFractionDigits = Math.min(10, Math.max(0, Math.trunc(options.maximumFractionDigits ?? 2) || 0));
  const minimumFractionDigits = Math.min(maximumFractionDigits, Math.max(0, Math.trunc(options.minimumFractionDigits ?? 0) || 0));
  return new Intl.NumberFormat(FORMAT_LOCALE, { minimumFractionDigits, maximumFractionDigits }).format(
    roundHalfAwayFromZero(n, maximumFractionDigits)
  );
}

/**
 * A percent stored in percentage points, the way tax and markup columns hold it:
 * 5 -> "5%", 14.975 -> "14.975%", 0.5 -> "0.5%". Trailing zeros are trimmed.
 */
export function formatPercent(value: unknown, options: { maximumFractionDigits?: number } = {}): string {
  const n = toFiniteNumber(value);
  if (n === null) return EMPTY;
  const maximumFractionDigits = Math.min(6, Math.max(0, Math.trunc(options.maximumFractionDigits ?? 3) || 0));
  const text = formatNumber(n, { maximumFractionDigits });
  return `${text === '-0' ? '0' : text}%`;
}

/** "day" / "days", "company" / "companies", "box" / "boxes". Pass the plural for irregulars ("person", "people"). */
export function pluralize(count: unknown, singular: string, plural?: string): string {
  const n = toFiniteNumber(count);
  if (n !== null && Math.abs(n) === 1) return singular;
  if (plural) return plural;
  if (/[^aeiou]y$/i.test(singular)) return `${singular.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(singular)) return `${singular}es`;
  return `${singular}s`;
}

/** "1 day", "2 days", "1,234 records". A missing count is "—". */
export function formatCount(count: unknown, singular: string, plural?: string): string {
  const n = toFiniteNumber(count);
  if (n === null) return EMPTY;
  return `${formatNumber(n, { maximumFractionDigits: 0 })} ${pluralize(n, singular, plural)}`;
}

// ---------------------------------------------------------------------------
// Phone numbers (North American Numbering Plan, as Canadian numbers follow it)

export interface ParsedPhone {
  /** "+13065550142" — the form to store and to put in tel: links. */
  e164: string;
  /** "(306) 555-0142" */
  national: string;
  areaCode: string;
  exchange: string;
  subscriber: string;
  extension: string | null;
}

/**
 * Parses a Canadian/US number in any common writing — "306-555-0142",
 * "+1 (306) 555-0142", "3065550142 x21" — or returns null. Area and exchange
 * codes cannot start with 0 or 1 and cannot be N11 service codes (911 etc.).
 * Vanity letters ("1-800-FLOWERS") are rejected, not decoded.
 */
export function parsePhoneCA(value: unknown): ParsedPhone | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  let text = String(value).trim();
  if (!text) return null;
  let extension: string | null = null;
  const ext = /(?:ext\.?|extension|x|#)\s*(\d{1,6})\s*$/i.exec(text);
  if (ext) {
    extension = ext[1];
    text = text.slice(0, ext.index).trim();
  }
  if (/[a-z]/i.test(text)) return null;
  let digits = text.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
  if (digits.length !== 10) return null;
  const [areaCode, exchange, subscriber] = [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6)];
  const validCode = (code: string) => /^[2-9]/.test(code) && !/^\d11$/.test(code);
  if (!validCode(areaCode) || !validCode(exchange)) return null;
  return {
    e164: `+1${digits}`,
    national: `(${areaCode}) ${exchange}-${subscriber}`,
    areaCode,
    exchange,
    subscriber,
    extension,
  };
}

export function isValidPhoneCA(value: unknown): boolean {
  return parsePhoneCA(value) !== null;
}

/** "(306) 555-0142" or "(306) 555-0142 ext. 21". Empty is "—"; an unparseable value is shown as typed, never hidden. */
export function formatPhoneCA(value: unknown): string {
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) return EMPTY;
  const parsed = parsePhoneCA(value);
  if (!parsed) return String(value).trim();
  return parsed.extension ? `${parsed.national} ext. ${parsed.extension}` : parsed.national;
}

// ---------------------------------------------------------------------------
// Postal codes

// Canada Post never uses D, F, I, O, Q, or U (they read as other characters),
// and W and Z never start a code.
const POSTAL_RE = /^[ABCEGHJKLMNPRSTVXY]\d[ABCEGHJKLMNPRSTVWXYZ] ?\d[ABCEGHJKLMNPRSTVWXYZ]\d$/;

/** "s4p3y2" -> "S4P 3Y2", or null when it is not a Canadian postal code. */
export function normalizePostalCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const compact = value.trim().toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-Z]\d[A-Z]\d[A-Z]\d$/.test(compact)) return null;
  const spaced = `${compact.slice(0, 3)} ${compact.slice(3)}`;
  return POSTAL_RE.test(spaced) ? spaced : null;
}

export function isValidPostalCode(value: unknown): boolean {
  return normalizePostalCode(value) !== null;
}

/** "S4P 3Y2". Empty is "—"; an invalid value is shown as typed, never hidden. */
export function formatPostalCode(value: unknown): string {
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) return EMPTY;
  return normalizePostalCode(value) ?? String(value).trim();
}

/** The province(s) a postal code's first letter belongs to. X is shared by NT and NU. */
export function postalCodeProvinces(value: unknown): ProvinceCode[] {
  const code = normalizePostalCode(value);
  if (!code) return [];
  const byLetter: Record<string, ProvinceCode[]> = {
    A: ['NL'], B: ['NS'], C: ['PE'], E: ['NB'],
    G: ['QC'], H: ['QC'], J: ['QC'],
    K: ['ON'], L: ['ON'], M: ['ON'], N: ['ON'], P: ['ON'],
    R: ['MB'], S: ['SK'], T: ['AB'], V: ['BC'],
    X: ['NT', 'NU'], Y: ['YT'],
  };
  return byLetter[code[0]] ?? [];
}

// ---------------------------------------------------------------------------
// Dates. Two kinds of value, never to be confused:
//  - a calendar date "2026-12-19" (due dates, work days): it names a day, has
//    no time zone, and must render as that day everywhere. Parsing it with
//    new Date() makes it UTC midnight, which is the previous evening in
//    Saskatchewan — the off-by-one this module exists to prevent.
//  - a timestamp (created_at, signed_at): an instant, rendered on the
//    calendar day and clock of the company's province, not UTC or the server.

export interface DateOnlyParts {
  year: number;
  month: number;
  day: number;
}

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Strict "YYYY-MM-DD" naming a real day (2026-02-30 and 1900-02-29 are not days), else null. */
export function parseDateOnly(value: unknown): DateOnlyParts | null {
  if (typeof value !== 'string') return null;
  const match = DATE_ONLY_RE.exec(value.trim());
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const probe = new Date(Date.UTC(year, month - 1, day));
  // Date.UTC maps years 0-99 onto 1900-1999; put the year back before comparing.
  probe.setUTCFullYear(year);
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day
    ? { year, month, day }
    : null;
}

export function isDateOnlyString(value: unknown): value is string {
  return parseDateOnly(value) !== null;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const toDateOnlyString = ({ year, month, day }: DateOnlyParts) =>
  `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;

function dateOnlyToUtcMs(parts: DateOnlyParts): number {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  date.setUTCFullYear(parts.year);
  return date.getTime();
}

/** "Dec 19, 2026" (short), "December 19, 2026" (long), or the ISO day itself. Invalid is "—". */
export function formatDateOnly(value: unknown, style: 'short' | 'long' | 'iso' = 'short'): string {
  const parts = parseDateOnly(value);
  if (!parts) return EMPTY;
  if (style === 'iso') return toDateOnlyString(parts);
  return new Date(dateOnlyToUtcMs(parts)).toLocaleDateString(FORMAT_LOCALE, {
    timeZone: 'UTC',
    year: 'numeric',
    month: style === 'long' ? 'long' : 'short',
    day: 'numeric',
  });
}

/** Calendar arithmetic on a date-only string, immune to DST: "2026-12-31" + 1 = "2027-01-01". */
export function addDaysToDateOnly(value: unknown, days: number): string | null {
  const parts = parseDateOnly(value);
  if (!parts || !Number.isFinite(days)) return null;
  const shifted = new Date(dateOnlyToUtcMs(parts) + Math.trunc(days) * 86_400_000);
  return toDateOnlyString({ year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() });
}

/** Signed whole calendar days from one date-only string to another, else null. */
export function daysBetweenDateOnly(from: unknown, to: unknown): number | null {
  const a = parseDateOnly(from);
  const b = parseDateOnly(to);
  if (!a || !b) return null;
  return Math.round((dateOnlyToUtcMs(b) - dateOnlyToUtcMs(a)) / 86_400_000);
}

function toInstant(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== 'string' || !value.trim()) return null;
  // A date-shaped string that is not a real day ("2026-02-30") must stay
  // invalid: new Date() would roll it forward to Mar 2 without a word.
  if (DATE_ONLY_RE.test(value.trim())) return null;
  const when = new Date(value.trim());
  return Number.isNaN(when.getTime()) ? null : when;
}

/** The "YYYY-MM-DD" an instant falls on in a time zone. A date-only string is already a day and passes through. */
export function calendarDayInTimeZone(value: unknown, timeZone: string): string | null {
  const dateOnly = parseDateOnly(value);
  if (dateOnly) return toDateOnlyString(dateOnly);
  const when = toInstant(value);
  if (!when) return null;
  const parts = new Intl.DateTimeFormat(FORMAT_LOCALE, {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(when);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year').padStart(4, '0')}-${get('month')}-${get('day')}`;
}

/** The "YYYY-MM-DD" an instant falls on where the company works. */
export function calendarDayInProvince(value: unknown, province?: string | null): string | null {
  return calendarDayInTimeZone(value, provinceTimeZone(province));
}

/** Today where the company works — not the UTC day the server is on. */
export function todayInProvince(province?: string | null, now: Date = new Date()): string {
  return calendarDayInTimeZone(now, provinceTimeZone(province))!;
}

/**
 * A timestamp's calendar day where the company works, not the UTC day it was
 * stored on. A date-only string renders as itself in every province. Without
 * a province it uses the reader's own time zone (client components).
 */
export function formatLocalDate(value: unknown, province?: string | null): string {
  const dateOnly = parseDateOnly(value);
  if (dateOnly) return formatDateOnly(value);
  const when = toInstant(value);
  if (!when) return EMPTY;
  return when.toLocaleDateString(FORMAT_LOCALE, {
    ...(province ? { timeZone: provinceTimeZone(province) } : {}),
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/** "9:32 p.m." on the company's clock. A date-only string has no time and is "—". */
export function formatLocalTime(value: unknown, province?: string | null): string {
  if (parseDateOnly(value)) return EMPTY;
  const when = toInstant(value);
  if (!when) return EMPTY;
  return when.toLocaleTimeString(FORMAT_LOCALE, {
    ...(province ? { timeZone: provinceTimeZone(province) } : {}),
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * "Dec 19, 2026, 9:32 p.m. CST" on the company's clock, zone named so a printed
 * record means the same thing wherever it is read. A date-only string renders
 * as the plain date — no invented midnight. Pass timeZoneName: false to drop
 * the zone where space is tight.
 */
export function formatLocalDateTime(
  value: unknown,
  province?: string | null,
  options: { timeZoneName?: boolean } = {}
): string {
  if (parseDateOnly(value)) return formatDateOnly(value);
  const when = toInstant(value);
  if (!when) return EMPTY;
  return when.toLocaleString(FORMAT_LOCALE, {
    ...(province ? { timeZone: provinceTimeZone(province) } : {}),
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    ...(options.timeZoneName === false ? {} : { timeZoneName: 'short' as const }),
  });
}

/**
 * "Today", "Yesterday", "Tomorrow", "In 5 days", "3 days ago" — counted in
 * calendar days where the company works, not 24-hour spans, so an evening
 * timestamp is still today. Beyond 30 days either way it falls back to the
 * plain date, which says more than "In 214 days".
 */
export function relativeDayLabel(value: unknown, province?: string | null, now: Date = new Date()): string {
  const day = province ? calendarDayInProvince(value, province) : calendarDayInTimeZone(value, Intl.DateTimeFormat().resolvedOptions().timeZone);
  if (!day) return EMPTY;
  const today = province ? todayInProvince(province, now) : calendarDayInTimeZone(now, Intl.DateTimeFormat().resolvedOptions().timeZone)!;
  const diff = daysBetweenDateOnly(today, day)!;
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  if (diff > 1 && diff <= 30) return `In ${formatCount(diff, 'day')}`;
  if (diff < -1 && diff >= -30) return `${formatCount(-diff, 'day')} ago`;
  return formatDateOnly(day);
}

// ---------------------------------------------------------------------------

/** A timestamp in the company's province time zone, so server-rendered and
 *  browser-rendered copies of the same moment always agree. Without a province
 *  it falls back to the reader's own time zone (client components). */
export function formatDateTime(value: unknown, province?: string | null): string {
  if (!value) return '—';
  const when = new Date(String(value));
  if (Number.isNaN(when.getTime())) return String(value);
  return when.toLocaleString('en-CA', { ...(province ? { timeZone: provinceTimeZone(province) } : {}), year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
/**
 * Display text for a module field. Pass the company province so datetime
 * fields render on the company's clock instead of the server's (UTC in
 * production). Date fields are calendar dates and never shift; a legacy
 * timestamp in a date field is read on the company's day when a province is
 * given, and by its stored date part otherwise.
 */
export function formatValue(type: FieldType, value: unknown, province?: string | null): string {
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) return EMPTY;
  switch (type) {
    case 'money':
      return formatMoney(value);
    case 'number':
      return formatNumber(value);
    case 'boolean':
      if (typeof value === 'boolean') return value ? 'Yes' : 'No';
      if (value === 'true' || value === 1) return 'Yes';
      if (value === 'false' || value === 0) return 'No';
      return String(value);
    case 'tel':
      return formatPhoneCA(value);
    case 'date': {
      if (parseDateOnly(value)) return formatDateOnly(value);
      const day = province ? calendarDayInProvince(value, province) : calendarDayInTimeZone(String(value).slice(0, 10), 'UTC');
      if (day) return formatDateOnly(day);
      // A date-shaped value that is no real day (2026-02-30) never shows; plain words ('soon', 'TBD') show as typed
      return /^\d{4}-\d{1,2}-\d{1,2}/.test(String(value).trim()) ? EMPTY : String(value);
    }
    case 'datetime':
      return formatLocalDateTime(value, province, { timeZoneName: false });
    case 'list':
      return Array.isArray(value) ? (value.length ? value.map((item) => String(item)).join(', ') : EMPTY) : String(value);
    default:
      if (Array.isArray(value)) return value.length ? value.map((item) => String(item)).join(', ') : EMPTY;
      if (typeof value === 'object') return EMPTY;
      return String(value);
  }
}
