import { ceil, compact, core, fmt, numField, readFields, round, selField, boolField, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';

const fields: CalcField[] = [
  numField('areaSqft', 'Floor area', 'sq ft', 400, 20, 15000, 10),
  selField('material', 'Flooring material', 'tile', [
    ['tile', 'Porcelain floor tile'],
    ['lvp', 'Luxury vinyl plank (LVP)'],
    ['laminate', 'Laminate flooring'],
    ['eng_hw', 'Engineered hardwood'],
  ]),
  boolField('includeUnderlay', 'Include flooring underlayment (LVP / laminate / hardwood)', true),
  numField('waste', 'Cutting & pattern waste', '%', 10, 0, 30, 1),
];

export const tileSubfloorTakeoff: Calculator = {
  id: 'tile-subfloor-takeoff',
  name: 'Tile, LVP, laminate & hardwood takeoff',
  trade: 'flooring',
  category: 'Building takeoff',
  summary: 'Estimates flooring coverage with waste plus underlayment for planks/hardwood or thinset mortar and sanded grout bags for porcelain tile.',
  fields,
  keywords: ['flooring', 'tile', 'porcelain', 'lvp', 'vinyl plank', 'laminate', 'hardwood', 'thinset', 'grout', 'underlayment'],
  run(input: CalcInput): CalcResult {
    const warnings: string[] = [];
    const p = readFields(input, fields, warnings);
    const area = p.n('areaSqft');
    const mat = p.s('material');
    const w = 1 + p.n('waste') / 100;
    const covSqft = round(area * w, 1);

    const floorCode =
      mat === 'lvp' ? 'FLOOR-LVP'
      : mat === 'laminate' ? 'FLOOR-LAMINATE'
      : mat === 'eng_hw' ? 'FLOOR-ENG-HW'
      : 'FLOOR-TILE';

    const isTile = mat === 'tile';
    const underlaySqft = !isTile && p.b('includeUnderlay') ? covSqft : 0;
    // ~1 bag (23 kg) thinset per ~55 sq ft; ~1 bag (10 kg) grout per ~120 sq ft
    const thinsetBags = isTile ? ceil(covSqft / 55) : 0;
    const groutBags = isTile ? ceil(covSqft / 120) : 0;

    if (isTile) {
      warnings.push('Check substrate flatness, deflection, and waterproofing/uncoupling membrane requirements prior to setting porcelain tile.');
    } else {
      warnings.push('Acclimate planks/hardwood on site and leave manufacturer expansion gaps around walls and transitions.');
    }

    const labourHrs = round(covSqft * (isTile ? 0.09 : 0.045), 1);

    const takeoff = compact([
      core(floorCode, covSqft, { note: `includes ${p.n('waste')}% cutting/pattern waste` }),
      core('UNDERLAY-FOAM', underlaySqft, { note: 'flooring underlayment sq ft' }),
      core('THINSET-23KG', thinsetBags, { note: '23 kg thinset mortar bags' }),
      core('GROUT-10KG', groutBags, { note: '10 kg sanded grout bags' }),
    ]);

    return {
      summary: [
        { label: 'Flooring coverage w/ waste', value: `${fmt(covSqft, 1)} sq ft`, emphasis: true },
        { label: 'Setting / underlay items', value: isTile ? `${thinsetBags} thinset · ${groutBags} grout` : underlaySqft > 0 ? `${fmt(underlaySqft, 0)} sq ft underlay` : 'No underlay' },
        { label: 'Net room area', value: `${fmt(area, 0)} sq ft` },
        { label: 'Installation labour estimate', value: `${fmt(labourHrs, 1)} hours` },
      ],
      values: values({
        net_area_sqft: round(area, 1),
        coverage_sqft: covSqft,
        underlay_sqft: underlaySqft,
        thinset_bags: thinsetBags,
        grout_bags: groutBags,
        est_labour_hours: labourHrs,
      }),
      takeoff,
      warnings,
      references: [
        'ANSI A108 / TCNA & manufacturer installation instructions for tile, LVP, laminate, and engineered wood',
        'Thinset (~55 sq ft/23 kg bag), grout (~120 sq ft/10 kg bag), and whole bags round up to catalog units',
      ],
    };
  },
};
