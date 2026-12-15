import { ceil, compact, core, fmt, numField, readFields, round, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';

const fields: CalcField[] = [
  numField('trunk', '3/4 in trunk length', 'ft', 30, 0, 5000, 1),
  numField('branch', '1/2 in branch length', 'ft', 80, 0, 10000, 1),
  numField('outlets', 'Fixture outlets', 'ea', 6, 1, 200, 1),
  numField('waste', 'Pipe waste', '%', 10, 0, 30, 1),
];

export const copperWaterSupply: Calculator = {
  id: 'copper-water-supply',
  name: 'Copper water-supply takeoff',
  trade: 'plumbing',
  category: 'Plumbing takeoff',
  summary: 'Type M copper trunk and branch pipe with fixture shut-offs and waste.',
  fields,
  keywords: ['copper', 'water supply', 'rough-in', 'pipe'],
  run(input: CalcInput): CalcResult {
    const warnings: string[] = [];
    const p = readFields(input, fields, warnings);
    const waste = 1 + p.n('waste') / 100;
    const trunk = p.n('trunk') * waste;
    const branch = p.n('branch') * waste;
    const outlets = ceil(p.n('outlets'));
    const takeoff = compact([core('CU-PIPE-3/4', trunk), core('CU-PIPE-1/2', branch), core('SHUTOFF-1/2', outlets), core('VALVE-BALL-3-4', 1)]);
    warnings.push('Fittings are not included; count fittings from the actual route and verify local requirements.');
    const summary = [{ label: 'Copper pipe', value: `${fmt(trunk, 0)} ft of 3/4 in and ${fmt(branch, 0)} ft of 1/2 in`, emphasis: true }, { label: 'Fixture shut-offs', value: `${outlets}` }];
    const resultValues = { trunk_ft: round(trunk, 1), branch_ft: round(branch, 1), outlets };
    return { summary, values: values(resultValues), takeoff, warnings, references: ['Entered route lengths plus waste; fitting count must be verified from drawings and site conditions.'] };
  },
};
