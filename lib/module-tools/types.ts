// What a module can do beyond add, edit and delete: live totals, checks across records, one-tap
// workflow steps, the next number to use, and a calculator. Everything here is plain functions on
// plain rows, so the server, the page and the tests all run the same code.
import { addDays, dateOnly } from '../calendar';

export type ToolRow = Record<string, unknown> & { id: string; title: string; status: string };
export type Tone = 'good' | 'warn' | 'bad' | 'plain';

export interface Tile {
  label: string;
  value: string;
  caption?: string;
  tone?: Tone;
  /** Tapping the tile shows only records on these statuses. */
  statuses?: string[];
}

export interface Finding {
  tone: Exclude<Tone, 'plain'>;
  text: string;
}

export interface AskField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'money' | 'date' | 'select';
  options?: string[];
  required?: boolean;
  min?: number;
  placeholder?: string;
  initial?: (row: ToolRow, today: string) => string;
}

export type Answers = Record<string, string>;
export type Patch = Record<string, unknown>;

export interface ModuleAction {
  id: string;
  label: string;
  /** Statuses it can be taken from. Checked again by the server on the record as it is then. */
  from: string[];
  /** A further condition on the record itself. */
  when?: (row: ToolRow) => boolean;
  ask?: AskField[];
  /** The columns to save, or why it can't be done. */
  apply: (row: ToolRow, answers: Answers, today: string) => Patch | { error: string };
  done: string;
}

export interface CalcInput {
  key: string;
  label: string;
  type?: 'number' | 'date' | 'select';
  options?: string[];
  placeholder?: string;
  initial?: string;
}

export interface CalcResult {
  lines: [label: string, value: string][];
  note?: string;
  /** Field values the result can start a new record with. */
  fill?: Record<string, string>;
}

export interface Calculator {
  title: string;
  help: string;
  inputs: CalcInput[];
  /** A result, or a sentence saying what is still needed. */
  run: (values: Answers, today: string) => CalcResult | string;
}

export interface ModuleTools {
  summary: (rows: ToolRow[], today: string) => Tile[];
  findings?: (rows: ToolRow[], today: string) => Finding[];
  /** Short facts shown under a record's status. */
  facts?: (row: ToolRow, today: string) => Finding[];
  actions: ModuleAction[];
  /** Warnings while a record is being filled in. They never block a save. */
  check?: (form: Record<string, unknown>, today: string) => string[];
  /** The field that carries a running number, and what the first one looks like. */
  numbering?: { field: string; first: string };
  calculator?: Calculator;
  /** For records that take a step every few days for years: the notes keep the latest steps only, so they never fill up. */
  rollingLog?: boolean;
}

/** A number from a column or an input, or null. */
export function num(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
export const same = (value: unknown) => text(value).toLowerCase().replace(/\s+/g, ' ');

export const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const dollars = (n: number) => new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: 2 }).format(cents(n));
export const plain = (n: number, places = 2) => new Intl.NumberFormat('en-CA', { maximumFractionDigits: places }).format(n);
export const plural = (n: number, one: string, many = `${one}s`) => `${plain(n)} ${n === 1 ? one : many}`;

export const total = (rows: ToolRow[], column: string) => rows.reduce((sum, r) => sum + (num(r[column]) ?? 0), 0);
export const on = (rows: ToolRow[], ...statuses: string[]) => rows.filter((r) => statuses.includes(r.status));
export const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '—');

/** Whole days from today to a date: negative once it has passed, null without a date. */
export function daysTo(value: unknown, today: string): number | null {
  const date = dateOnly(value);
  if (!date) return null;
  const days = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(days) ? days : null;
}

export const past = (rows: ToolRow[], column: string, today: string) => rows.filter((r) => (daysTo(r[column], today) ?? 0) < 0);
export const within = (rows: ToolRow[], column: string, today: string, days: number) =>
  rows.filter((r) => {
    const d = daysTo(r[column], today);
    return d !== null && d >= 0 && d <= days;
  });

/** Adds working days, skipping Saturdays and Sundays. Holidays differ by province and are left to the user. */
export function addWorkDays(date: string, days: number): string {
  let out = date;
  const direction = days < 0 ? -1 : 1;
  for (let left = Math.min(5000, Math.abs(Math.trunc(days))); left > 0; ) {
    out = addDays(out, direction);
    const day = new Date(`${out}T00:00:00Z`).getUTCDay();
    if (day !== 0 && day !== 6) left--;
  }
  return out;
}

/** The same day of a later month, or that month's last day if it is shorter. */
export function addMonthsTo(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Adds a dated line to the record's notes, so each step leaves a trail. */
export function logged(row: ToolRow, today: string, line: string): { notes: string } {
  const before = text(row.notes);
  return { notes: `${before ? `${before}\n` : ''}${today}: ${line}` };
}

/** The day of the latest step whose note starts this way, or null if none was logged. */
export function loggedOn(row: ToolRow, start: string): string | null {
  const lines = text(row.notes).split('\n').filter((l) => l.slice(12).startsWith(start) && /^\d{4}-\d{2}-\d{2}: /.test(l));
  return lines.at(-1)?.slice(0, 10) ?? null;
}

/** Keeps everything people typed and the latest `keep` dated lines. */
export function rolled(notes: string, keep = 60): string {
  const lines = notes.split('\n');
  const dated = /^\d{4}-\d{2}-\d{2}: /;
  let drop = lines.filter((l) => dated.test(l)).length - keep;
  return lines.filter((l) => !(dated.test(l) && drop-- > 0)).join('\n');
}

/** "Good. Seal replaced" from the parts that were filled in. */
export const said = (...parts: (string | undefined)[]) => parts.map((p) => text(p)).filter(Boolean).join('. ');

/** A step that moves a record from one status to another and writes down what happened. */
export function step(
  id: string,
  label: string,
  from: string[],
  to: string,
  line: string | ((a: Answers) => string),
  ask: AskField[] = [],
  extra?: (a: Answers, row: ToolRow, today: string) => Patch
): ModuleAction {
  return {
    id,
    label,
    from,
    ask: ask.length ? ask : undefined,
    apply: (row, a, today) => ({ status: to, ...logged(row, today, typeof line === 'string' ? line : line(a)), ...extra?.(a, row, today) }),
    done: `Moved to ${to}.`,
  };
}

export const askWho = (label: string, placeholder = 'Name'): AskField => ({ key: 'who', label, type: 'text', required: true, placeholder });
export const askWhat = (label: string, required = true): AskField => ({ key: 'what', label, type: 'textarea', required });
export const askWhen = (label: string, initial?: AskField['initial'], required = true): AskField => ({ key: 'when', label, type: 'date', required, initial });

/** Values used by more than one record, ignoring case and spacing. `scope` keeps the same number on two jobs from counting. */
export function repeats(rows: ToolRow[], column: string, scope?: string): { value: string; rows: ToolRow[] }[] {
  const seen = new Map<string, ToolRow[]>();
  for (const r of rows) {
    if (!same(r[column])) continue;
    const k = `${scope ? String(r[scope] ?? '') : ''}|${same(r[column])}`;
    seen.set(k, [...(seen.get(k) ?? []), r]);
  }
  return [...seen.values()].filter((g) => g.length > 1).map((g) => ({ value: text(g[0][column]), rows: g }));
}

export const repeatFindings = (rows: ToolRow[], column: string, what: string, scope?: string): Finding[] =>
  repeats(rows, column, scope).slice(0, 3).map((g) => ({ tone: 'warn', text: `${what} ${g.value} is on ${g.rows.length} records.` }));

/** The number after the highest one in use: RFI-009 gives RFI-010. `values` come newest first. */
export function nextNumber(values: unknown[], first: string): string {
  // The number is the first word, or the second when the first is only letters: "PO-1009 Switchgear", "PO 1009".
  // Its last digits are the ones that run, so RFI-2026-004 is the fourth, and a revision after them isn't counted.
  const read = (v: unknown) => {
    const word = /^(?:[A-Za-z.#-]+\s+(?=\d))?\S+/.exec(text(v))?.[0].replace(/(\d)[-_.]?r(?:ev)?\.?\d+$/i, '$1') ?? '';
    const m = /^(.*?)(\d{1,9})\D*$/.exec(word);
    return m && !/\d$/.test(m[1]) ? { n: Number(m[2]), prefix: m[1], width: m[2].length } : null;
  };
  const wantsPrefix = !!read(first)?.prefix;
  let best: ReturnType<typeof read> = null;
  for (const v of values) {
    const m = read(v);
    // "2000A breaker" isn't a running number when ours start with letters
    if (!m || (wantsPrefix && !/[a-z]/i.test(m.prefix))) continue;
    // Newest first, so the latest style of number is the one carried on
    if (!best || (same(m.prefix) === same(best.prefix) && m.n > best.n)) best = { n: m.n, width: m.width, prefix: best ? best.prefix : m.prefix };
  }
  return best ? `${best.prefix}${String(best.n + 1).padStart(best.width, '0')}` : first;
}

/** Reads every named input as a number from 0 up, or says which one is missing. */
export function needNumbers<K extends string>(values: Answers, wanted: Record<K, string>): Record<K, number> | string {
  const out = {} as Record<K, number>;
  for (const k of Object.keys(wanted) as K[]) {
    const n = num(values[k]);
    if (n === null) return `Enter ${wanted[k]}.`;
    if (n < 0 || n > 1e9) return `Check ${wanted[k]}: it has to be zero or more.`;
    out[k] = n;
  }
  return out;
}
