import { ceil, compact, core, fmt, numField, readFields, round, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';

const fields: CalcField[] = [
  numField('qty', 'Quantity', 'ea', 1, 1, 100, 1),
];

export const kitchenFaucetReplacement: Calculator = {
  id: 'kitchen-faucet-replacement',
  name: 'Kitchen faucet replacement',
  trade: 'plumbing',
  category: 'Plumbing takeoff',
  summary: 'Kitchen faucet replacement materials and standard installation takeoff.',
  fields,
  keywords: ['kitchen faucet replacement', 'plumbing', 'replacement'],
  run(input: CalcInput): CalcResult {
    const warnings: string[] = [];
    const p = readFields(input, fields, warnings);
    const qty = ceil(p.n('qty'));
    const takeoff = compact([core('FAUCET-KITCHEN', qty), core('SUPPLY-LINE-FAUCET-16IN', qty), core('SHUTOFF-1/2', qty)]);
    warnings.push('Confirm existing rough-in condition, isolation access and disposal requirements before quoting.');
    const summary = [
      { label: 'Units', value: `${qty}`, emphasis: true },
      { label: 'Priced takeoff lines', value: `${takeoff.length}` },
    ];
    const resultValues = { qty };
    return { summary, values: values(resultValues), takeoff, warnings, references: ['Takeoff assumes a serviceable existing rough-in; verify site conditions.'] };
  },
};
