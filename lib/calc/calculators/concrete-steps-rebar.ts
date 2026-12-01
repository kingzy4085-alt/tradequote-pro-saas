import { ceil, compact, core, fmt, numField, readFields, round, selField, boolField, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';

const fields: CalcField[] = [
  numField('lengthFt', 'Pad / landing length', 'ft', 8, 1, 100, 0.5),
  numField('widthFt', 'Pad / landing width', 'ft', 4, 1, 100, 0.5),
  numField('thicknessIn', 'Concrete thickness', 'in', 6, 3, 24, 0.5),
  numField('stepsCount', 'Number of steps (0 = flat pad only)', undefined, 3, 0, 25, 1),
  selField('mixMpa', 'Concrete strength', '25', [['25', '25 MPa concrete'], ['32', '32 MPa concrete']]),
  boolField('useBags', 'Price small volume as 30 kg bags instead of ready-mix m3', false),
  numField('gravelBaseIn', 'Crushed gravel base depth', 'in', 4, 0, 18, 1),
  numField('rebarLengthM', 'Reinforcing rebar length (10M)', 'm', 18, 0, 500, 2),
  numField('waste', 'Concrete & gravel waste', '%', 10, 0, 25, 1),
];

export const concreteStepsRebar: Calculator = {
  id: 'concrete-steps-rebar',
  name: 'Concrete steps, landing & rebar estimator',
  trade: 'concrete',
  category: 'Building takeoff',
  summary: 'Estimates concrete volume (ready-mix m3 or 30 kg bags), 10M rebar, and 3/4 in gravel base for exterior/interior concrete steps and landings.',
  fields,
  keywords: ['concrete', 'steps', 'stairs', 'landing', 'rebar', 'gravel', '25 mpa', '32 mpa', 'bagged'],
  run(input: CalcInput): CalcResult {
    const warnings: string[] = [];
    const p = readFields(input, fields, warnings);
    const L = p.n('lengthFt');
    const W = p.n('widthFt');
    const thickFt = p.n('thicknessIn') / 12;
    const steps = Math.round(p.n('stepsCount'));
    const w = 1 + p.n('waste') / 100;

    // Landing volume + simple triangular/stepped riser allowance (~0.5 ft rise x ~0.92 ft run per step)
    const padCuFt = L * W * thickFt;
    const stepCuFt = steps > 0 ? steps * W * (6 / 12) * (11 / 12) * 0.5 : 0;
    const totalCuFt = (padCuFt + stepCuFt) * w;
    const volumeM3 = round(totalCuFt * 0.0283168, 2);
    const bags30Kg = ceil(volumeM3 / 0.014);
    const gravelM3 = p.n('gravelBaseIn') > 0 ? round(L * W * (p.n('gravelBaseIn') / 12) * 0.0283168 * w, 2) : 0;
    const rebarM = round(p.n('rebarLengthM') * w, 1);

    const mixCode = p.s('mixMpa') === '32' ? 'CONC-32MPA' : 'CONC-25MPA';

    if (!p.b('useBags') && volumeM3 < 1) {
      warnings.push(`Estimated volume is ${fmt(volumeM3, 2)} m3; small-load ready-mix delivery fees may apply or bagged mix may be more practical.`);
    }
    if (steps > 0) {
      warnings.push('Confirm uniform riser height, tread depth, and handrail requirements under NBC 9.8.4 (Stairs, ramps, handrails and guards).');
    }
    warnings.push('Formwork lumber, curing compound, and anchor bolts/dowels are not included in this takeoff.');

    const labourHrs = round(volumeM3 * 2.2 + rebarM * 0.05 + gravelM3 * 1.2, 1);

    const takeoff = compact([
      p.b('useBags')
        ? core('CONC-BAG-30KG', bags30Kg, { note: `~${fmt(volumeM3, 2)} m3 total concrete (~0.014 m3/bag)` })
        : core(mixCode, volumeM3, { note: `${p.s('mixMpa')} MPa ready-mix with ${p.n('waste')}% waste` }),
      core('REBAR-10M', rebarM, { note: '10M reinforcing steel with waste' }),
      core('GRAVEL-BASE', gravelM3, { note: '3/4 in crushed gravel base' }),
    ]);

    return {
      summary: [
        { label: 'Concrete volume', value: `${fmt(volumeM3, 2)} m3 (${p.b('useBags') ? `${bags30Kg} x 30 kg bags` : `${p.s('mixMpa')} MPa ready-mix`})`, emphasis: true },
        { label: '10M rebar', value: `${fmt(rebarM, 1)} m` },
        { label: 'Gravel base', value: `${fmt(gravelM3, 2)} m3` },
        { label: 'Steps / risers', value: `${steps} step${steps === 1 ? '' : 's'}` },
        { label: 'Concrete & prep labour', value: `${fmt(labourHrs, 1)} hours` },
      ],
      values: values({
        volume_m3: volumeM3,
        bags_30kg: bags30Kg,
        rebar_10m_m: rebarM,
        gravel_base_m3: gravelM3,
        steps_count: steps,
        est_labour_hours: labourHrs,
      }),
      takeoff,
      warnings,
      references: [
        'CSA A23.1 / A23.2 (Concrete materials and methods) & NBC 2020 Section 9.8 (Stairs, ramps, handrails and guards)',
        '1 cu ft = 0.0283168 m3; 30 kg concrete bag yields ~0.014 m3',
      ],
    };
  },
};
