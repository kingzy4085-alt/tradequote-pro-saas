// en-CA formatting: the shared helpers in lib/format.ts and lib/provinces.ts.
// These pin the behaviours the duplicate call-site formatters disagreed on —
// negative zero, null-as-$0.00, date-only strings shifting a day west of UTC,
// invalid dates rolling into the next month, and half-cent rounding that must
// match Postgres numeric (lib/billing-math.ts cents()).
import { describe, expect, it } from 'vitest';
import {
  addDaysToDateOnly,
  calendarDayInProvince,
  daysBetweenDateOnly,
  formatCount,
  formatDateOnly,
  formatLocalDate,
  formatLocalDateTime,
  formatLocalTime,
  formatMoney,
  formatNumber,
  formatPercent,
  formatPhoneCA,
  formatPostalCode,
  formatValue,
  isDateOnlyString,
  isValidPhoneCA,
  isValidPostalCode,
  normalizePostalCode,
  parseDateOnly,
  parseMoneyInput,
  parsePhoneCA,
  pluralize,
  postalCodeProvinces,
  relativeDayLabel,
  roundHalfAwayFromZero,
  toFiniteNumber,
  todayInProvince,
} from '@/lib/format';
import { cents } from '@/lib/billing-math';
import {
  isProvinceCode,
  normalizeProvinceCode,
  provinceName,
  provinceTimeZone,
  PROVINCES,
} from '@/lib/provinces';

describe('toFiniteNumber', () => {
  it('accepts numbers and plain numeric strings (PostgREST numeric columns)', () => {
    expect(toFiniteNumber(1234.5)).toBe(1234.5);
    expect(toFiniteNumber('1234.50')).toBe(1234.5);
    expect(toFiniteNumber('1,234.50')).toBe(1234.5);
    expect(toFiniteNumber(' -42 ')).toBe(-42);
    expect(toFiniteNumber('.5')).toBe(0.5);
    expect(toFiniteNumber(0)).toBe(0);
  });

  it('rejects the values Number() would silently turn into 0 or 1', () => {
    for (const junk of [null, undefined, '', '  ', true, false, [], [5], {}, 'abc', '12a', '0x10', '1.2.3', NaN, Infinity, -Infinity]) {
      expect(toFiniteNumber(junk), String(junk)).toBeNull();
    }
  });
});

describe('roundHalfAwayFromZero', () => {
  it('rounds half away from zero like Postgres numeric', () => {
    expect(roundHalfAwayFromZero(1.005)).toBe(1.01);
    expect(roundHalfAwayFromZero(-1.005)).toBe(-1.01);
    expect(roundHalfAwayFromZero(2.675)).toBe(2.68);
    expect(roundHalfAwayFromZero(0.125)).toBe(0.13);
    expect(roundHalfAwayFromZero(2.5, 0)).toBe(3);
    expect(roundHalfAwayFromZero(-2.5, 0)).toBe(-3);
    expect(roundHalfAwayFromZero(1.004)).toBe(1);
    expect(roundHalfAwayFromZero(1.1 * 1.1)).toBe(1.21);
  });

  it('never returns negative zero', () => {
    expect(Object.is(roundHalfAwayFromZero(-0.001), 0)).toBe(true);
    expect(Object.is(roundHalfAwayFromZero(-0), 0)).toBe(true);
  });

  it('agrees with billing-math cents() across a sweep of half-cent values', () => {
    for (let i = -5000; i <= 5000; i += 1) {
      const v = (i * 10 + 5) / 1000; // x.xx5 exactly
      expect(roundHalfAwayFromZero(v), String(v)).toBe(cents(v));
      const w = i / 7; // repeating decimals from real divisions
      expect(roundHalfAwayFromZero(w), String(w)).toBe(cents(w));
    }
  });

  it('is NaN for junk', () => {
    expect(roundHalfAwayFromZero(null)).toBeNaN();
    expect(roundHalfAwayFromZero('abc')).toBeNaN();
  });
});

describe('formatMoney', () => {
  it('formats CAD en-CA with grouping and cents', () => {
    expect(formatMoney(0)).toBe('$0.00');
    expect(formatMoney(1234.5)).toBe('$1,234.50');
    expect(formatMoney('1234.50')).toBe('$1,234.50');
    expect(formatMoney(1000000)).toBe('$1,000,000.00');
    expect(formatMoney(999999999.995)).toBe('$1,000,000,000.00');
    expect(formatMoney(0.1 + 0.2)).toBe('$0.30');
  });

  it('shows missing values as a dash, never $0.00', () => {
    for (const junk of [null, undefined, '', '  ', 'abc', NaN, Infinity, true, []]) {
      expect(formatMoney(junk), String(junk)).toBe('—');
    }
  });

  it('never prints negative zero', () => {
    expect(formatMoney(-0)).toBe('$0.00');
    expect(formatMoney(-0.001)).toBe('$0.00');
    expect(formatMoney(-0.004)).toBe('$0.00');
    expect(formatMoney(-0.005)).toBe('-$0.01');
  });

  it('rounds half-cents away from zero, matching the stored amount', () => {
    expect(formatMoney(1.005)).toBe('$1.01');
    expect(formatMoney(-1.005)).toBe('-$1.01');
    expect(formatMoney(0.004)).toBe('$0.00');
    expect(formatMoney(0.005)).toBe('$0.01');
  });

  it('negatives, whole dollars, accounting, and dash-for-zero', () => {
    expect(formatMoney(-1234.5)).toBe('-$1,234.50');
    expect(formatMoney(299, { whole: true })).toBe('$299');
    expect(formatMoney(299.5, { whole: true })).toBe('$300');
    expect(formatMoney(-299.5, { whole: true })).toBe('-$300');
    expect(formatMoney(-1234.5, { accounting: true })).toBe('($1,234.50)');
    expect(formatMoney(1234.5, { accounting: true })).toBe('$1,234.50');
    expect(formatMoney(0, { dashForZero: true })).toBe('—');
    expect(formatMoney(-0.001, { dashForZero: true })).toBe('—');
    expect(formatMoney(0.01, { dashForZero: true })).toBe('$0.01');
  });
});

describe('parseMoneyInput', () => {
  it('parses what people type and paste', () => {
    expect(parseMoneyInput('$1,234.50')).toBe(1234.5);
    expect(parseMoneyInput('1 234.50')).toBe(1234.5);
    expect(parseMoneyInput('299 CAD')).toBe(299);
    expect(parseMoneyInput('CAD 299')).toBe(299);
    expect(parseMoneyInput('CA$299.00')).toBe(299);
    expect(parseMoneyInput('-42')).toBe(-42);
    expect(parseMoneyInput('42-')).toBe(-42);
    expect(parseMoneyInput('(250.00)')).toBe(-250);
    expect(parseMoneyInput('($1,000.005)')).toBe(-1000.01);
    expect(parseMoneyInput(12.345)).toBe(12.35);
    expect(parseMoneyInput('0')).toBe(0);
    expect(Object.is(parseMoneyInput('-0.001'), 0)).toBe(true);
  });

  it('rejects junk instead of guessing', () => {
    for (const junk of ['', ' ', 'abc', '12a', '1.2.3', '$', '()', '1,2,3.4.5', null, undefined, {}, NaN]) {
      expect(parseMoneyInput(junk), String(junk)).toBeNull();
    }
  });
});

describe('formatNumber and formatPercent', () => {
  it('groups en-CA and trims trailing zeros', () => {
    expect(formatNumber(1234567.891)).toBe('1,234,567.89');
    expect(formatNumber(1.5)).toBe('1.5');
    expect(formatNumber(1000)).toBe('1,000');
    expect(formatNumber('2500.00')).toBe('2,500');
    expect(formatNumber(-0.001)).toBe('0');
    expect(formatNumber(2.5, { maximumFractionDigits: 0 })).toBe('3');
    expect(formatNumber(-2.5, { maximumFractionDigits: 0 })).toBe('-3');
    expect(formatNumber(1.5, { minimumFractionDigits: 2 })).toBe('1.50');
    expect(formatNumber(null)).toBe('—');
    expect(formatNumber('abc')).toBe('—');
  });

  it('percents are percentage points, trailing zeros trimmed', () => {
    expect(formatPercent(5)).toBe('5%');
    expect(formatPercent(14.975)).toBe('14.975%');
    expect(formatPercent(0.5)).toBe('0.5%');
    expect(formatPercent(13)).toBe('13%');
    expect(formatPercent(0)).toBe('0%');
    expect(formatPercent(-0.0001)).toBe('0%');
    expect(formatPercent(-2.5)).toBe('-2.5%');
    expect(formatPercent(null)).toBe('—');
  });
});

describe('pluralize and formatCount', () => {
  it('singular only for exactly one', () => {
    expect(pluralize(1, 'day')).toBe('day');
    expect(pluralize(-1, 'day')).toBe('day');
    expect(pluralize(0, 'day')).toBe('days');
    expect(pluralize(2, 'day')).toBe('days');
    expect(pluralize(1.5, 'hour')).toBe('hours');
  });

  it('regular English endings and irregular overrides', () => {
    expect(pluralize(2, 'company')).toBe('companies');
    expect(pluralize(2, 'box')).toBe('boxes');
    expect(pluralize(2, 'status')).toBe('statuses');
    expect(pluralize(2, 'day')).toBe('days'); // vowel + y keeps the y
    expect(pluralize(2, 'person', 'people')).toBe('people');
    expect(pluralize(1, 'person', 'people')).toBe('person');
  });

  it('formatCount groups the number', () => {
    expect(formatCount(1, 'record')).toBe('1 record');
    expect(formatCount(1234, 'record')).toBe('1,234 records');
    expect(formatCount(0, 'record')).toBe('0 records');
    expect(formatCount(null, 'record')).toBe('—');
  });
});

describe('phone numbers', () => {
  it('parses common writings to E.164 and national display', () => {
    for (const raw of ['306-555-0142', '(306) 555-0142', '3065550142', '+1 306 555 0142', '1-306-555-0142', '306.555.0142']) {
      const parsed = parsePhoneCA(raw);
      expect(parsed?.e164, raw).toBe('+13065550142');
      expect(parsed?.national, raw).toBe('(306) 555-0142');
      expect(parsed?.extension, raw).toBeNull();
    }
    expect(parsePhoneCA('306-555-0142 x21')?.extension).toBe('21');
    expect(parsePhoneCA('306-555-0142 ext. 123')?.extension).toBe('123');
    expect(parsePhoneCA('1-800-555-0142')?.areaCode).toBe('800');
  });

  it('rejects numbers that cannot exist in the NANP', () => {
    for (const junk of [
      '555-0142', // no area code
      '106-555-0142', // area code starts with 1 (and is not a country code here: 10 digits)
      '006-555-0142', // area code starts with 0
      '911-555-0142', // N11 service code as area code
      '306-911-0142', // N11 as exchange
      '306-155-0142', // exchange starts with 1
      '306-055-0142', // exchange starts with 0
      '1-800-FLOWERS', // vanity letters are not decoded
      '306-555-014', // too short
      '306-555-01422', // too long
      '+44 20 7946 0958', // not NANP
      '',
      null,
      undefined,
    ]) {
      expect(parsePhoneCA(junk), String(junk)).toBeNull();
      expect(isValidPhoneCA(junk), String(junk)).toBe(false);
    }
  });

  it('formats for display, keeping unparseable values visible', () => {
    expect(formatPhoneCA('3065550142')).toBe('(306) 555-0142');
    expect(formatPhoneCA('306-555-0142 x21')).toBe('(306) 555-0142 ext. 21');
    expect(formatPhoneCA('')).toBe('—');
    expect(formatPhoneCA(null)).toBe('—');
    expect(formatPhoneCA('ask for the shop')).toBe('ask for the shop');
  });
});

describe('postal codes', () => {
  it('normalizes case and spacing', () => {
    expect(normalizePostalCode('s4p3y2')).toBe('S4P 3Y2');
    expect(normalizePostalCode('S4P 3Y2')).toBe('S4P 3Y2');
    expect(normalizePostalCode(' t2p-1j9 ')).toBe('T2P 1J9');
    expect(normalizePostalCode('H0H 0H0')).toBe('H0H 0H0'); // Santa's code is structurally valid
  });

  it('rejects letters Canada Post never uses', () => {
    // D F I O Q U appear nowhere; W and Z never start a code.
    for (const junk of ['D4P 3Y2', 'S4D 3Y2', 'S4P 3YF', 'W1A 1A1', 'Z1A 1A1', 'I1A 1A1', '12345', 'S4P3Y', 'S4P 3Y22', '', null]) {
      expect(normalizePostalCode(junk), String(junk)).toBeNull();
      expect(isValidPostalCode(junk), String(junk)).toBe(false);
    }
    // W and Z are fine after the first letter.
    expect(isValidPostalCode('S4W 3Z2')).toBe(true);
  });

  it('formats and maps the first letter to its province(s)', () => {
    expect(formatPostalCode('s4p3y2')).toBe('S4P 3Y2');
    expect(formatPostalCode('')).toBe('—');
    expect(formatPostalCode('not a code')).toBe('not a code');
    expect(postalCodeProvinces('S4P 3Y2')).toEqual(['SK']);
    expect(postalCodeProvinces('T2P 1J9')).toEqual(['AB']);
    expect(postalCodeProvinces('V6B 1A1')).toEqual(['BC']);
    expect(postalCodeProvinces('M4B 1B3')).toEqual(['ON']);
    expect(postalCodeProvinces('H2Y 1C6')).toEqual(['QC']);
    expect(postalCodeProvinces('A1A 1A1')).toEqual(['NL']);
    expect(postalCodeProvinces('X0A 0H0')).toEqual(['NT', 'NU']); // X is shared
    expect(postalCodeProvinces('junk')).toEqual([]);
  });
});

describe('provinces', () => {
  it('covers all 10 provinces and 3 territories exactly once', () => {
    expect(PROVINCES).toHaveLength(13);
    expect(new Set(PROVINCES.map((p) => p.code)).size).toBe(13);
  });

  it('normalizes codes and names in any case or spacing', () => {
    expect(normalizeProvinceCode('SK')).toBe('SK');
    expect(normalizeProvinceCode('sk')).toBe('SK');
    expect(normalizeProvinceCode(' Sask. ')).toBe('SK');
    expect(normalizeProvinceCode('Saskatchewan')).toBe('SK');
    expect(normalizeProvinceCode('Québec')).toBe('QC');
    expect(normalizeProvinceCode('PEI')).toBe('PE');
    expect(normalizeProvinceCode('Prince Edward Island')).toBe('PE');
    expect(normalizeProvinceCode('Newfoundland')).toBe('NL');
    expect(normalizeProvinceCode('NWT')).toBe('NT');
    expect(normalizeProvinceCode('XX')).toBeNull();
    expect(normalizeProvinceCode('')).toBeNull();
    expect(normalizeProvinceCode(null)).toBeNull();
    expect(normalizeProvinceCode(42)).toBeNull();
  });

  it('names and zones resolve through normalization', () => {
    expect(provinceName('sk')).toBe('Saskatchewan');
    expect(provinceName('Alberta')).toBe('Alberta');
    expect(provinceName(null)).toBe('');
    expect(provinceTimeZone('SK')).toBe('America/Regina');
    expect(provinceTimeZone('saskatchewan')).toBe('America/Regina');
    expect(provinceTimeZone('NL')).toBe('America/St_Johns');
    expect(provinceTimeZone(null)).toBe('America/Toronto');
    expect(isProvinceCode('SK')).toBe(true);
    expect(isProvinceCode('sk')).toBe(false);
  });
});

describe('date-only values', () => {
  it('parses real days, including leap days', () => {
    expect(parseDateOnly('2026-12-19')).toEqual({ year: 2026, month: 12, day: 19 });
    expect(parseDateOnly('2028-02-29')).toEqual({ year: 2028, month: 2, day: 29 }); // leap year
    expect(parseDateOnly('2000-02-29')).not.toBeNull(); // divisible by 400
    expect(isDateOnlyString('2026-01-01')).toBe(true);
  });

  it('rejects days that do not exist instead of rolling into the next month', () => {
    for (const junk of ['2026-02-30', '2026-02-29', '1900-02-29', '2026-13-01', '2026-00-10', '2026-12-32', '2026-12-00', '2026-1-1', '12/19/2026', '2026-12-19T00:00:00Z', '', null]) {
      expect(parseDateOnly(junk), String(junk)).toBeNull();
    }
  });

  it('formats without shifting, in every style', () => {
    expect(formatDateOnly('2026-12-19')).toBe('Dec 19, 2026');
    expect(formatDateOnly('2026-12-19', 'long')).toBe('December 19, 2026');
    expect(formatDateOnly('2026-12-19', 'iso')).toBe('2026-12-19');
    expect(formatDateOnly('2026-02-30')).toBe('—');
    expect(formatDateOnly(null)).toBe('—');
  });

  it('adds days across month, year, and leap boundaries', () => {
    expect(addDaysToDateOnly('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToDateOnly('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDaysToDateOnly('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDaysToDateOnly('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDaysToDateOnly('2026-03-08', 1)).toBe('2026-03-09'); // DST changeover is still one calendar day
    expect(addDaysToDateOnly('junk', 1)).toBeNull();
  });

  it('counts signed calendar days', () => {
    expect(daysBetweenDateOnly('2026-12-19', '2026-12-25')).toBe(6);
    expect(daysBetweenDateOnly('2026-12-25', '2026-12-19')).toBe(-6);
    expect(daysBetweenDateOnly('2026-12-19', '2027-12-19')).toBe(365);
    expect(daysBetweenDateOnly('2028-01-01', '2029-01-01')).toBe(366);
    expect(daysBetweenDateOnly('2026-12-19', 'junk')).toBeNull();
  });
});

describe('timestamps on the company clock', () => {
  it('an evening in Saskatchewan is not tomorrow, even though UTC has rolled over', () => {
    // 2026-12-20T03:32Z is 9:32 p.m. Dec 19 in Regina, 12:02 a.m. Dec 20 in St. John's.
    expect(formatLocalDate('2026-12-20T03:32:00Z', 'SK')).toBe('Dec 19, 2026');
    expect(formatLocalDate('2026-12-20T03:32:00Z', 'NL')).toBe('Dec 20, 2026');
    expect(calendarDayInProvince('2026-12-20T03:32:00Z', 'SK')).toBe('2026-12-19');
    expect(calendarDayInProvince('2026-12-20T03:32:00Z', 'BC')).toBe('2026-12-19');
  });

  it('a date-only string renders as itself in every province (no UTC-midnight shift)', () => {
    for (const { code } of PROVINCES) {
      expect(formatLocalDate('2026-12-19', code), code).toBe('Dec 19, 2026');
      expect(calendarDayInProvince('2026-12-19', code), code).toBe('2026-12-19');
    }
  });

  it('Saskatchewan keeps CST all year; Ontario springs forward and falls back', () => {
    expect(formatLocalDateTime('2026-01-15T18:00:00Z', 'SK')).toContain('12:00 p.m. CST');
    expect(formatLocalDateTime('2026-07-15T18:00:00Z', 'SK')).toContain('12:00 p.m. CST');
    expect(formatLocalDateTime('2026-01-15T18:00:00Z', 'ON')).toContain('1:00 p.m. EST');
    expect(formatLocalDateTime('2026-07-15T18:00:00Z', 'ON')).toContain('2:00 p.m. EDT');
    // Spring forward 2026-03-08: 2:30 a.m. Toronto does not exist; 07:30Z is 3:30 EDT.
    expect(formatLocalTime('2026-03-08T07:30:00Z', 'ON')).toBe('3:30 a.m.');
    // Fall back 2026-11-01: 1:30 a.m. happens twice, and the zone name tells them apart.
    expect(formatLocalDateTime('2026-11-01T05:30:00Z', 'ON')).toContain('1:30 a.m. EDT');
    expect(formatLocalDateTime('2026-11-01T06:30:00Z', 'ON')).toContain('1:30 a.m. EST');
    // Regina has no repeated hour that day.
    expect(formatLocalDateTime('2026-11-01T07:30:00Z', 'SK')).toContain('1:30 a.m. CST');
  });

  it('year boundary follows the company day, not UTC', () => {
    expect(calendarDayInProvince('2027-01-01T05:59:00Z', 'SK')).toBe('2026-12-31');
    expect(calendarDayInProvince('2027-01-01T06:00:00Z', 'SK')).toBe('2027-01-01');
    expect(todayInProvince('SK', new Date('2027-01-01T05:59:00Z'))).toBe('2026-12-31');
    expect(todayInProvince('NL', new Date('2027-01-01T03:29:00Z'))).toBe('2026-12-31');
    expect(todayInProvince('NL', new Date('2027-01-01T03:30:00Z'))).toBe('2027-01-01');
  });

  it('date-time and time formats, with junk as a dash', () => {
    expect(formatLocalDateTime('2026-12-20T03:32:00Z', 'SK')).toBe('Dec 19, 2026, 9:32 p.m. CST');
    expect(formatLocalDateTime('2026-12-20T03:32:00Z', 'SK', { timeZoneName: false })).toBe('Dec 19, 2026, 9:32 p.m.');
    expect(formatLocalDateTime('2026-12-19', 'SK')).toBe('Dec 19, 2026'); // no invented midnight
    expect(formatLocalTime('2026-12-20T03:32:00Z', 'SK')).toBe('9:32 p.m.');
    expect(formatLocalTime('2026-12-19', 'SK')).toBe('—');
    for (const junk of ['', null, undefined, 'not a date', '2026-13-40T99:99:99Z', '2026-02-30']) {
      expect(formatLocalDate(junk, 'SK'), String(junk)).toBe('—');
      expect(formatLocalDateTime(junk, 'SK'), String(junk)).toBe('—');
      expect(calendarDayInProvince(junk, 'SK'), String(junk)).toBeNull();
    }
  });

  it('lowercase and full-name provinces resolve instead of falling back to Toronto', () => {
    expect(formatLocalDate('2026-12-20T03:32:00Z', 'sk')).toBe('Dec 19, 2026');
    expect(formatLocalDate('2026-12-20T03:32:00Z', 'Saskatchewan')).toBe('Dec 19, 2026');
  });
});

describe('relativeDayLabel', () => {
  const now = new Date('2026-12-20T03:32:00Z'); // evening of Dec 19 in Saskatchewan

  it('counts calendar days where the company works, not 24-hour spans', () => {
    expect(relativeDayLabel('2026-12-19', 'SK', now)).toBe('Today');
    expect(relativeDayLabel('2026-12-20T03:32:00Z', 'SK', now)).toBe('Today'); // same instant, UTC says Dec 20
    expect(relativeDayLabel('2026-12-18', 'SK', now)).toBe('Yesterday');
    expect(relativeDayLabel('2026-12-20', 'SK', now)).toBe('Tomorrow');
    expect(relativeDayLabel('2026-12-25', 'SK', now)).toBe('In 6 days');
    expect(relativeDayLabel('2026-12-16', 'SK', now)).toBe('3 days ago');
  });

  it('falls back to the plain date beyond 30 days', () => {
    expect(relativeDayLabel('2027-01-18', 'SK', now)).toBe('In 30 days');
    expect(relativeDayLabel('2027-01-19', 'SK', now)).toBe('Jan 19, 2027');
    expect(relativeDayLabel('2026-11-19', 'SK', now)).toBe('30 days ago');
    expect(relativeDayLabel('2026-11-18', 'SK', now)).toBe('Nov 18, 2026');
    expect(relativeDayLabel('junk', 'SK', now)).toBe('—');
  });
});

describe('formatValue', () => {
  it('money and number fields, missing as dash', () => {
    expect(formatValue('money', 1234.5)).toBe('$1,234.50');
    expect(formatValue('money', null)).toBe('—');
    expect(formatValue('money', '')).toBe('—');
    expect(formatValue('number', '2500.00')).toBe('2,500');
    expect(formatValue('number', 'abc')).toBe('—');
  });

  it('boolean fields read string and numeric forms honestly', () => {
    expect(formatValue('boolean', true)).toBe('Yes');
    expect(formatValue('boolean', false)).toBe('No');
    expect(formatValue('boolean', 'true')).toBe('Yes');
    expect(formatValue('boolean', 'false')).toBe('No'); // was "Yes": a non-empty string is truthy
    expect(formatValue('boolean', 1)).toBe('Yes');
    expect(formatValue('boolean', 0)).toBe('No');
  });

  it('date fields never shift and never invent a day', () => {
    expect(formatValue('date', '2026-03-01')).toBe('Mar 1, 2026');
    expect(formatValue('date', '2026-02-30')).toBe('—'); // was Mar 2, 2026
    // Legacy timestamp in a date field, read on the company day when known.
    expect(formatValue('date', '2026-12-20T03:32:00Z', 'SK')).toBe('Dec 19, 2026');
    expect(formatValue('date', '2026-12-20T03:32:00Z')).toBe('Dec 20, 2026');
  });

  it('datetime fields use the company clock when a province is given', () => {
    expect(formatValue('datetime', '2026-12-20T03:32:00Z', 'SK')).toBe('Dec 19, 2026, 9:32 p.m.');
    expect(formatValue('datetime', 'junk', 'SK')).toBe('—');
  });

  it('tel fields format Canadian numbers', () => {
    expect(formatValue('tel', '3065550142')).toBe('(306) 555-0142');
    expect(formatValue('tel', 'ask for the shop')).toBe('ask for the shop');
  });

  it('text, list, and object values', () => {
    expect(formatValue('text', 'Regina')).toBe('Regina');
    expect(formatValue('text', '   ')).toBe('—');
    expect(formatValue('text', null)).toBe('—');
    expect(formatValue('list', ['a', 'b'])).toBe('a, b');
    expect(formatValue('list', [])).toBe('—');
    expect(formatValue('text', { nested: true })).toBe('—'); // was "[object Object]"
  });
});
