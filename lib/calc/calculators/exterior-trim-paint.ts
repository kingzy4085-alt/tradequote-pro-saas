import { ceil, compact, core, fmt, numField, readFields, round, selField, boolField, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';

const fields: CalcField[] = [
  selField('surfaceType', 'Primary surface type', 'exterior', [
    ['exterior', 'Exterior siding & trim'],
    ['interior_walls', 'Interior walls & trim'],
    ['ceilings', 'Ceilings'],
  ]),
  numField('areaSqft', 'Paintable surface area', 'sq ft', 1200, 50, 25000, 25),
  numField('coats', 'Number of finish coats', undefined, 2, 1, 4, 1),
  boolField('includePrimer', 'Include primer coat', true),
  numField('caulkTubes', 'Paintable caulking tubes', undefined, 8, 0, 200, 1),
  numField('waste', 'Paint & prep waste', '%', 10, 0, 25, 1),
];

export const exteriorTrimPaint: Calculator = {
  id: 'exterior-trim-paint',
  name: 'Paint, primer & caulk takeoff estimator',
  trade: 'painting',
  category: 'Building takeoff',
  summary: 'Estimates 3.78 L paint and primer cans (exterior acrylic, interior latex, or ceiling paint) plus caulking tubes and application labour.',
  fields,
  keywords: ['painting', 'paint', 'primer', 'caulk', 'exterior', 'interior', 'ceiling', 'coats', 'gallons'],
  run(input: CalcInput): CalcResult {
    const warnings: string[] = [];
    const p = readFields(input, fields, warnings);
    const surf = p.s('surfaceType');
    const area = p.n('areaSqft');
    const coats = Math.round(p.n('coats'));
    const caulk = Math.round(p.n('caulkTubes'));
    const w = 1 + p.n('waste') / 100;

    // ~350 sq ft coverage per 3.78 L can per coat
    const paintCans = ceil(((area * coats) / 350) * w);
    const primerCans = p.b('includePrimer') ? ceil((area / 350) * w) : 0;
    const paintCode = surf === 'interior_walls' ? 'PAINT-INT' : surf === 'ceilings' ? 'PAINT-CEILING' : 'PAINT-EXT';
    const paintLabel = surf === 'interior_walls' ? 'Interior latex' : surf === 'ceilings' ? 'Ceiling paint' : 'Exterior acrylic';

    if (surf === 'exterior') {
      warnings.push('Check ambient temperature, humidity, wind, and substrate moisture before applying exterior coatings.');
    }
    warnings.push('Porous, rough, or heavily textured surfaces may reduce spreading rates below 350 sq ft per 3.78 L can.');

    const labourHrs = round((area * coats) * 0.008 + primerCans * 1.1 + caulk * 0.1, 1);

    const takeoff = compact([
      core(paintCode, paintCans, { note: `${paintLabel} (${coats} coat${coats === 1 ? '' : 's'})` }),
      core('PRIMER', primerCans, { note: 'primer coat' }),
      core('CAULK', caulk, { note: '300 mL paintable caulking tubes' }),
    ]);

    return {
      summary: [
        { label: 'Finish paint cans (3.78 L)', value: `${paintCans} can${paintCans === 1 ? '' : 's'} (${paintLabel})`, emphasis: true },
        { label: 'Primer cans (3.78 L)', value: p.b('includePrimer') ? `${primerCans} can${primerCans === 1 ? '' : 's'}` : 'Not included' },
        { label: 'Caulking tubes', value: `${caulk} tube${caulk === 1 ? '' : 's'}` },
        { label: 'Total coat coverage', value: `${fmt(area * coats, 0)} sq ft` },
        { label: 'Painting labour estimate', value: `${fmt(labourHrs, 1)} hours` },
      ],
      values: values({
        area_sqft: round(area, 1),
        coats,
        paint_cans: paintCans,
        primer_cans: primerCans,
        caulk_tubes: caulk,
        est_labour_hours: labourHrs,
      }),
      takeoff,
      warnings,
      references: [
        'Spreading rate assumes ~350 sq ft per 3.78 L can on smooth/moderately textured surfaces',
        'Quantities round up to whole 3.78 L cans and caulking tubes',
      ],
    };
  },
};
