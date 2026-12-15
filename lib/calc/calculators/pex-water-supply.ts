import { ceil, compact, core, fmt, numField, readFields, round, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';

const fields: CalcField[] = [
  numField('trunk', '3/4 in trunk length', 'ft', 40, 0, 5000, 1),
  numField('branch', '1/2 in branch length', 'ft', 120, 0, 10000, 1),
  numField('outlets', 'Fixture outlets', 'ea', 8, 1, 200, 1),
  numField('elbows', '1/2 in elbows', 'ea', 12, 0, 500, 1),
  numField('waste', 'Pipe waste', '%', 10, 0, 30, 1),
];

export const pexWaterSupply: Calculator = {
  id: 'pex-water-supply',
  name: 'PEX water-supply takeoff',
  trade: 'plumbing',
  category: 'Plumbing takeoff',
  summary: 'PEX trunk and branch pipe, crimp rings, elbows, adapters and shut-off valves with waste.',
  fields,
  keywords: ['pex', 'water supply', 'crimp', 'rough-in'],
  run(input: CalcInput): CalcResult {
    const warnings: string[] = [];
    const p = readFields(input, fields, warnings);
    const waste = 1 + p.n('waste') / 100;
    const trunk = p.n('trunk') * waste;
    const branch = p.n('branch') * waste;
    const outlets = ceil(p.n('outlets'));
    const elbows = ceil(p.n('elbows'));
    const rings = outlets * 2 + elbows * 2 + 2;
    const takeoff = compact([
      core('PEX-3/4', trunk), core('PEX-1/2', branch),
      core('PEX-CRIMP-RING-1-2-100PK', rings), core('PEX-CRIMP-RING-3-4-100PK', 2),
      core('PEX-ELBOW-1-2-BRASS-50PK', elbows), core('PEX-BARB-ADAPTER-1-2-MPT', outlets),
      core('SHUTOFF-1/2', outlets), core('VALVE-BALL-3-4', 1),
    ]);
    warnings.push('Verify pipe sizing, support, pressure testing and local code requirements before installation.');
    const summary = [
      { label: 'PEX pipe', value: `${fmt(trunk, 0)} ft of 3/4 in and ${fmt(branch, 0)} ft of 1/2 in`, emphasis: true },
      { label: 'Fixture outlets', value: `${outlets}` },
      { label: 'Crimp connections', value: `${rings + 2}` },
    ];
    const resultValues = { trunk_ft: round(trunk, 1), branch_ft: round(branch, 1), outlets, elbows, rings };
    return { summary, values: values(resultValues), takeoff, warnings, references: ['Takeoff allowance based on entered lengths, fittings and waste; verify adopted plumbing code.'] };
  },
};
