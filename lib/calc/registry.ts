// The calculators come from calculators/catalog.ts, the one file that decides them. Consumers use only the
// exports below: CALCULATORS, getCalculator, defaultInput, runCalculator, inputSchema, numberInput, and the
// trade groups (CALC_TRADE_GROUPS, tradeGroupOf, calculatorsForGroup) the estimates pages filter by.
import type { Trade } from '@/lib/costbook/types';
import { CALCULATOR_CATALOG, CALCULATOR_TRADES, CALCULATOR_TRADE_LABEL } from '@/calculators/catalog';
import type { CalcInput, CalcValue, Calculator } from './types';

export type * from './types';
export { numberInput } from './common';

/** Every calculator, trade by trade, exactly as calculators/catalog.ts lists them. */
export const CALCULATORS: readonly Calculator[] = CALCULATOR_TRADES.flatMap((t) => CALCULATOR_CATALOG[t]);

/**
 * The four trades a contractor picks between in the estimate editor. Electrical, plumbing and HVAC are
 * their own groups; every building trade (carpentry, concrete, drywall and the rest) and site work is General.
 */
export const CALC_TRADE_GROUPS = CALCULATOR_TRADES;
export type CalcTradeGroup = (typeof CALC_TRADE_GROUPS)[number];
export const CALC_TRADE_GROUP_LABEL: Record<CalcTradeGroup, string> = CALCULATOR_TRADE_LABEL;

export const tradeGroupOf = (trade: Trade): CalcTradeGroup => (trade === 'electrical' || trade === 'plumbing' || trade === 'hvac' ? trade : 'general');

export const isCalcTradeGroup = (x: unknown): x is CalcTradeGroup => typeof x === 'string' && (CALC_TRADE_GROUPS as readonly string[]).includes(x);

/** The calculators of one trade group, in registry order. */
export function calculatorsForGroup(group: CalcTradeGroup): Calculator[] {
  return [...(CALCULATOR_CATALOG[group] ?? [])];
}

export function getCalculator(id: string): Calculator | undefined {
  return CALCULATORS.find((c) => c.id === id);
}

/** Each field's default, which is what a fresh form shows. */
export function defaultInput(calc: Calculator): CalcInput {
  return Object.fromEntries(calc.fields.map((f) => [f.key, f.default])) as Record<string, CalcValue>;
}

/** Runs a calculator by id, or returns null for an unknown id. */
export function runCalculator(id: string, input: CalcInput): ReturnType<Calculator['run']> | null {
  const calc = getCalculator(id);
  return calc ? calc.run({ ...defaultInput(calc), ...input }) : null;
}

/** JSON Schema for a calculator's input, for the AI assistant's tool definitions. */
export function inputSchema(calc: Calculator): { type: 'object'; properties: Record<string, object>; additionalProperties: false } {
  const properties: Record<string, object> = {};
  for (const f of calc.fields) {
    const description = [f.label, f.unit ? `(${f.unit})` : '', f.help ?? ''].filter(Boolean).join(' ');
    if (f.type === 'number') properties[f.key] = { type: 'number', description, ...(f.min !== undefined ? { minimum: f.min } : {}), ...(f.max !== undefined ? { maximum: f.max } : {}) };
    else if (f.type === 'boolean') properties[f.key] = { type: 'boolean', description };
    else properties[f.key] = { type: 'string', description, enum: (f.options ?? []).map((o) => o.value) };
  }
  return { type: 'object', properties, additionalProperties: false };
}

