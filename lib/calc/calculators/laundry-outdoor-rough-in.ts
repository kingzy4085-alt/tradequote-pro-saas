import { ceil, compact, core, fmt, numField, readFields, round, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';

const fields: CalcField[] = [
  numField('washerBoxes', 'Washer boxes', 'ea', 1, 0, 20, 1),
  numField('hoseBibbs', 'Frost-free hose bibbs', 'ea', 1, 0, 20, 1),
  numField('pipe', '1/2 in PEX branch length', 'ft', 50, 0, 2000, 1),
];

export const laundryOutdoorRoughIn: Calculator = {
  id: 'laundry-outdoor-rough-in',
  name: 'Laundry and outdoor rough-in',
  trade: 'plumbing',
  category: 'Plumbing takeoff',
  summary: 'Washer-box and frost-free hose-bibb takeoff with PEX branches and shut-offs.',
  fields,
  keywords: ['laundry', 'washer box', 'hose bibb', 'pex', 'rough-in'],
  run(input: CalcInput): CalcResult {
    const warnings: string[] = [];
    const p = readFields(input, fields, warnings);
    const washers = ceil(p.n('washerBoxes')), bibbs = ceil(p.n('hoseBibbs')), pipe = p.n('pipe') * 1.1;
    const outlets = washers * 2 + bibbs;
    const takeoff = compact([core('WASHER-BOX-1-2', washers), core('HOSE-BIBB-FROSTFREE-12IN', bibbs), core('PEX-1/2', pipe), core('PEX-CRIMP-RING-1-2-100PK', outlets * 2), core('SHUTOFF-1/2', bibbs)]);
    warnings.push('Confirm freeze protection, drainage, backflow protection and local rough-in requirements.');
    const summary = [{ label: 'Rough-in points', value: `${washers} washer box, ${bibbs} hose bibb`, emphasis: true }, { label: 'PEX branch', value: `${fmt(pipe, 0)} ft including 10% waste` }];
    const resultValues = { washer_boxes: washers, hose_bibbs: bibbs, pipe_ft: round(pipe, 1) };
    return { summary, values: values(resultValues), takeoff, warnings, references: ['Takeoff includes a 10% pipe allowance; verify freeze and backflow requirements locally.'] };
  },
};
