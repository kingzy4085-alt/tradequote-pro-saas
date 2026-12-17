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

/** Provinces where it is a weekday within sending hours right now. */
export function openProvinces(now: Date): string[] {
  return Object.keys(zones).filter((province) => {
    const { weekday, hour } = local(now, zones[province]);
    return schedule.weekdays.includes(weekday) && hour >= schedule.startHour && hour < schedule.endHour;
  });
}

/**
 * The warm-up week and its daily cap, from the times of past sends. A day counts only once it reached half of that
 * week's cap, and five of those make a week. Pausing, or sending a trickle, therefore never jumps ahead to a bigger cap.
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
