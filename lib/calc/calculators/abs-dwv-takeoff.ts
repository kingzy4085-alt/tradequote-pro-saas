import { ceil, compact, core, fmt, numField, readFields, round, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';

const fields: CalcField[] = [
  numField('pipe15', '1-1/2 in pipe', 'ft', 30, 0, 10000, 1),
  numField('pipe2', '2 in pipe', 'ft', 20, 0, 10000, 1),
  numField('pipe3', '3 in pipe', 'ft', 20, 0, 10000, 1),
  numField('traps', '1-1/2 in P-traps', 'ea', 4, 0, 200, 1),
  numField('tees', '1-1/2 in sanitary tees', 'ea', 4, 0, 200, 1),
  numField('waste', 'Pipe waste', '%', 10, 0, 30, 1),
];

export const absDwvTakeoff: Calculator = {
  id: 'abs-dwv-takeoff',
  name: 'ABS DWV takeoff',
  trade: 'plumbing',
  category: 'Plumbing takeoff',
  summary: 'ABS drain, waste and vent pipe with common fittings from entered route quantities.',
  fields,
  keywords: ['abs', 'dwv', 'drain', 'waste', 'vent'],
  run(input: CalcInput): CalcResult {
    const warnings: string[] = [];
    const p = readFields(input, fields, warnings);
    const waste = 1 + p.n('waste') / 100;
    const pipe15 = p.n('pipe15') * waste, pipe2 = p.n('pipe2') * waste, pipe3 = p.n('pipe3') * waste;
    const traps = ceil(p.n('traps')), tees = ceil(p.n('tees'));
    const takeoff = compact([core('ABS-1-1/2', pipe15), core('ABS-2', pipe2), core('ABS-3', pipe3), core('ABS-PTRAP-1-1-2', traps), core('ABS-SANTEE-1-1-2', tees), core('ABS-CEMENT-118ML', ceil((pipe15 + pipe2 + pipe3) / 100))]);
    warnings.push('Verify fixture-unit sizing, slope, cleanouts and venting against the adopted plumbing code.');
    const summary = [{ label: 'ABS pipe', value: `${fmt(pipe15 + pipe2 + pipe3, 0)} ft total`, emphasis: true }, { label: 'P-traps', value: `${traps}` }, { label: 'Sanitary tees', value: `${tees}` }];
    const resultValues = { pipe_1_5_ft: round(pipe15, 1), pipe_2_ft: round(pipe2, 1), pipe_3_ft: round(pipe3, 1), traps, tees };
    return { summary, values: values(resultValues), takeoff, warnings, references: ['Quantities are a takeoff aid; verify sizing, slope and venting with the adopted plumbing code.'] };
  },
};
