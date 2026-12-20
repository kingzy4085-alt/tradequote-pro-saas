import { isDate } from '../calendar';
import { CONTROLS_TOOLS } from './controls';
import { FIELD_TOOLS } from './field';
import { MONEY_TOOLS } from './money';
import { PEOPLE_TOOLS } from './people';
import { RESOURCE_TOOLS } from './resources';
import { nextNumber, num, rolled, text } from './types';
import type { Answers, Finding, ModuleAction, ModuleTools, Patch, Tile, ToolRow } from './types';

export type * from './types';

export const MODULE_TOOLS: Record<string, ModuleTools> = { ...FIELD_TOOLS, ...CONTROLS_TOOLS, ...MONEY_TOOLS, ...RESOURCE_TOOLS, ...PEOPLE_TOOLS };

export function getModuleTools(slug: string): ModuleTools | undefined {
  return Object.hasOwn(MODULE_TOOLS, slug) ? MODULE_TOOLS[slug] : undefined;
}

export interface ModuleSummaryData {
  tiles: Tile[];
  findings: Finding[];
  /** The next running number: for each project that has some, and for anything else. */
  next?: { field: string; byProject: Record<string, string>; otherwise: string };
  /** How many records were counted, when there are more than that. */
  countedFirst?: number;
}

/** Everything above a module's list. `all` is for numbering, which goes by project even when one project is being viewed. */
export function summarize(tools: ModuleTools, rows: ToolRow[], today: string, all: ToolRow[] = rows): ModuleSummaryData {
  const out: ModuleSummaryData = { tiles: tools.summary(rows, today), findings: rows.length ? (tools.findings?.(rows, today) ?? []) : [] };
  if (tools.numbering) {
    const { field, first } = tools.numbering;
    const projects = new Map<string, unknown[]>();
    for (const r of all) if (typeof r.project_id === 'string') projects.set(r.project_id, [...(projects.get(r.project_id) ?? []), r[field]]);
    const otherwise = nextNumber(all.map((r) => r[field]), first);
    // A purchase order's number is its name and runs across the whole company. RFIs and submittals start again on each job.
    out.next = { field, otherwise, byProject: field === 'title' ? {} : Object.fromEntries([...projects].map(([id, values]) => [id, nextNumber(values, first)])) };
  }
  return out;
}

/** The steps a record can take now. */
export function actionsFor(tools: ModuleTools | undefined, row: ToolRow): ModuleAction[] {
  return tools?.actions.filter((a) => a.from.includes(row.status) && (a.when?.(row) ?? true)) ?? [];
}

/** Checks what was typed for an action. Returns clean answers, or a message for each field. */
export function readAnswers(action: ModuleAction, input: unknown): { ok: true; answers: Answers } | { ok: false; errors: Record<string, string> } {
  const given = input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const answers: Answers = {};
  const errors: Record<string, string> = {};
  for (const f of action.ask ?? []) {
    const raw = given[f.key];
    const value = typeof raw === 'number' ? String(raw) : text(raw);
    answers[f.key] = value;
    if (!value) {
      if (f.required) errors[f.key] = `${f.label} is required`;
      continue;
    }
    if (f.type === 'number' || f.type === 'money') {
      const n = num(value);
      if (n === null || Math.abs(n) > 1e9) errors[f.key] = `${f.label} must be a number`;
      else if (f.min !== undefined && n < f.min) errors[f.key] = `${f.label} must be at least ${f.min}`;
    } else if (f.type === 'date' && !isDate(value)) errors[f.key] = 'Pick a date';
    else if (f.type === 'select' && !f.options?.includes(value)) errors[f.key] = 'Pick one from the list';
    else if (value.length > (f.type === 'textarea' ? 2000 : 300)) errors[f.key] = `${f.label} is too long`;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, answers };
}

/** The change an action makes to a record as it is now, or why it can't be made. */
export function runAction(tools: ModuleTools, id: string, row: ToolRow, answers: Answers, today: string): { patch: Patch; done: string } | { error: string } {
  const action = actionsFor(tools, row).find((a) => a.id === id);
  if (!action) return { error: `This record is ${row.status || 'changed'} now, so that step no longer applies. Reload the list.` };
  const patch = action.apply(row, answers, today);
  if ('error' in patch) return { error: String(patch.error) };
  return { patch: tools.rollingLog && typeof patch.notes === 'string' ? { ...patch, notes: rolled(patch.notes) } : patch, done: action.done };
}
