import { ceil, compact, core, fmt, numField, readFields, round, selField, boolField, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';

const fields: CalcField[] = [
  numField('battAreaSqft', 'Batt / cavity insulation area', 'sq ft', 1000, 0, 20000, 25),
  selField('battRValue', 'Batt R-value', 'R20', [
    ['R12', 'R-12 batts'],
    ['R14', 'R-14 batts'],
    ['R20', 'R-20 batts'],
    ['R22', 'R-22 batts'],
    ['R24', 'R-24 batts'],
    ['R31', 'R-31 batts'],
  ]),
  numField('blownR50Sqft', 'Blown attic area (R-50)', 'sq ft', 0, 0, 20000, 25),
  numField('xpsSqft', 'Rigid 2 in XPS foam area', 'sq ft', 0, 0, 10000, 25, 'Priced per 4 x 8 ft sheet (32 sq ft).'),
  boolField('includePoly', 'Include 6 mil poly vapour barrier on batt/wall area', true),
  numField('waste', 'Insulation & vapour barrier waste', '%', 8, 0, 25, 1),
];

export const atticWallInsulation: Calculator = {
  id: 'attic-wall-insulation',
  name: 'Batt, blown attic & rigid XPS insulation estimator',
  trade: 'insulation',
  category: 'Building takeoff',
  summary: 'Estimates batt insulation by R-value, R-50 blown attic coverage, 2 in rigid XPS foam sheets, and 6 mil polyethylene vapour barrier.',
  fields,
  keywords: ['insulation', 'r-value', 'r20', 'r50', 'blown', 'batt', 'vapour barrier', 'poly', 'xps', 'foam'],
  run(input: CalcInput): CalcResult {
    const warnings: string[] = [];
    const p = readFields(input, fields, warnings);
    const battArea = p.n('battAreaSqft');
    const rVal = p.s('battRValue');
    const blownArea = p.n('blownR50Sqft');
    const xpsArea = p.n('xpsSqft');
    const w = 1 + p.n('waste') / 100;

    const battCov = round(battArea * w, 1);
    const blownCov = round(blownArea * w, 1);
    const polyCov = p.b('includePoly') ? round((battArea + blownArea) * w, 1) : 0;
    const xpsSheets = xpsArea > 0 ? ceil((xpsArea * w) / 32) : 0;

    const battCode = `INSUL-BATT-${rVal}`;
    const totalSqft = round(battCov + blownCov + xpsSheets * 32, 1);

    if (blownArea > 0) {
      warnings.push('Confirm attic depth rulers, soffit baffles/ventilation chutes, and sealing around penetrations/pot lights before blowing insulation.');
    }
    if (xpsSheets > 0) {
      warnings.push('Check fire/thermal barrier requirements and fastening/adhesive rules where rigid foam is installed in occupied or basement spaces.');
    }
    warnings.push('Verify target R-values against NBC 9.36 / provincial energy code climate zone requirements.');

    const labourHrs = round(battCov * 0.012 + blownCov * 0.008 + polyCov * 0.008 + xpsSheets * 0.25, 1);

    const takeoff = compact([
      core(battCode, battCov, { note: `${rVal.replace('R', 'R-')} batt coverage with waste` }),
      core('INSUL-BLOWN-R50', blownCov, { note: 'R-50 blown attic coverage with waste' }),
      core('POLY-6MIL', polyCov, { note: '6 mil vapour barrier coverage with waste' }),
      core('XPS-2IN', xpsSheets, { note: '4 x 8 ft sheets (32 sq ft each)' }),
    ]);

    return {
      summary: [
        { label: 'Batt insulation', value: battCov > 0 ? `${fmt(battCov, 0)} sq ft (${rVal.replace('R', 'R-')})` : 'None', emphasis: true },
        { label: 'Blown R-50 attic', value: blownCov > 0 ? `${fmt(blownCov, 0)} sq ft` : 'None' },
        { label: '2 in XPS rigid foam', value: xpsSheets > 0 ? `${xpsSheets} sheet${xpsSheets === 1 ? '' : 's'}` : 'None' },
        { label: '6 mil poly barrier', value: polyCov > 0 ? `${fmt(polyCov, 0)} sq ft` : 'Not included' },
        { label: 'Insulation labour estimate', value: `${fmt(labourHrs, 1)} hours` },
      ],
      values: values({
        batt_sqft: battCov,
        blown_r50_sqft: blownCov,
        xps_sheets: xpsSheets,
        poly_6mil_sqft: polyCov,
        total_insul_sqft: totalSqft,
        est_labour_hours: labourHrs,
      }),
      takeoff,
      warnings,
      references: [
        'National Building Code energy efficiency provisions & CSA A101 / CAN/ULC-S701 / S702 insulation standards',
        'Batt, blown, and poly quantities are priced per sq ft; XPS foam rounds up to whole 4 x 8 ft sheets',
      ],
    };
  },
};

