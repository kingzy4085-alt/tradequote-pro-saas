// When cold outreach may send and how much: the warm-up ramp and local business hours in outreach/warmup-schedule.json.
import schedule from '@/outreach/warmup-schedule.json';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const zones: Record<string, string> = schedule.provinceTimezones;

/** Sends before this date were manual or tests, so they don't move the warm-up forward. */
export const COUNT_SENDS_FROM = `${schedule.countSendsFrom}T00:00:00.000Z`;

function local(at: Date, timeZone: string): { date: string; weekday: number; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit' }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, weekday: WEEKDAYS.indexOf(get('weekday').slice(0, 3)), hour: Number(get('hour')) };
}

/** The calendar day a send counts toward. One time zone for every province, so there is a single daily cap. */
export const capDay = (at: Date): string => local(at, schedule.capTimezone).date;

/** Canadian federal holidays as local dates. Conservative: a province that doesn't observe one just waits a day. */
export function isFederalHoliday(date: string): boolean {
  const [y, m, d] = date.split('-').map(Number);
  const fixed = ['01-01', '07-01', '09-30', '11-11', '12-25', '12-26'];
  if (fixed.includes(date.slice(5))) return true;
  const nthWeekday = (month: number, weekday: number, n: number) => {
    const first = new Date(Date.UTC(y, month - 1, 1)).getUTCDay();
    return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
  };
  if (m === 9 && d === nthWeekday(9, 1, 1)) return true; // Labour Day
  if (m === 10 && d === nthWeekday(10, 1, 2)) return true; // Thanksgiving
  if (m === 5) {
    // Victoria Day: the Monday on or before May 24
    const may24 = new Date(Date.UTC(y, 4, 24)).getUTCDay();
    if (d === 24 - ((may24 + 6) % 7)) return true;
  }
  // Good Friday, from Easter Sunday (Anonymous Gregorian computus)
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, dd = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - dd - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, mm = Math.floor((a + 11 * h + 22 * l) / 451);
  const easter = new Date(Date.UTC(y, Math.floor((h + l - 7 * mm + 114) / 31) - 1, ((h + l - 7 * mm + 114) % 31) + 1));
  const goodFriday = new Date(easter.getTime() - 2 * 86_400_000).toISOString().slice(0, 10);
  return date === goodFriday;
}

/**
 * Provinces where it is a sending day (weekdays in warmup-schedule.json, every day of the week by choice) within
 * sending hours right now. Federal holidays are skipped only while skipFederalHolidays is true; it is off by choice.
 */
export function openProvinces(now: Date): string[] {
  return Object.keys(zones).filter((province) => {
    const { date, weekday, hour } = local(now, zones[province]);
    return schedule.weekdays.includes(weekday) && hour >= schedule.startHour && hour < schedule.endHour && !(schedule.skipFederalHolidays && isFederalHoliday(date));
  });
}

/**
 * The warm-up week and its daily cap, from the times of past sends. A day counts only once it reached half of that
 * week's cap, and sendingDaysPerWeek (7: sending runs every day) of those make a week. Pausing, or sending a trickle, therefore never jumps ahead to a bigger cap.
 */
export function warmup(sentAt: string[], now: Date): { week: number; cap: number } {
  const today = capDay(now);
  const perDay = new Map<string, number>();
  for (const at of sentAt) {
    const day = capDay(new Date(at));
    if (day < today) perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }
  const weeks = schedule.weeks;
  let index = 0;
  let days = 0;
  for (const day of [...perDay.keys()].sort()) {
    if (index === weeks.length - 1) break;
    if (perDay.get(day)! * 2 < weeks[index].dailyCap) continue;
    if (++days === schedule.sendingDaysPerWeek) {
      index++;
      days = 0;
    }
  }
  return { week: weeks[index].week, cap: weeks[index].dailyCap };
}

/** The most one run may send, so the day's emails are spread over its runs instead of going out at once. */
export const perRun = (dailyCap: number): number => Math.ceil(dailyCap / schedule.runsPerDay);
