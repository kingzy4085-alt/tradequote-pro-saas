import { ceil, compact, core, fmt, numField, readFields, round, boolField, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';

const fields: CalcField[] = [
  numField('roofAreaSqft', 'Roof plane area', 'sq ft', 1800, 100, 15000, 50),
  numField('eaveLengthFt', 'Total eave / drip-edge length', 'ft', 140, 0, 2000, 5),
  numField('ridgeLengthFt', 'Hip & ridge length', 'ft', 50, 0, 1000, 5),
  numField('iceShieldSqft', 'Ice & water shield coverage', 'sq ft', 400, 0, 10000, 25, 'Priced per sq ft (200 sq ft roll reference).'),
  numField('ventsCount', 'Roof vents', undefined, 4, 0, 50, 1),
  boolField('includeNails', 'Include roofing coil nail box', true),
  numField('waste', 'Roofing material waste', '%', 12, 0, 30, 1),
];

export const roofFlashingVenting: Calculator = {
  id: 'roof-flashing-venting',
  name: 'Roofing trim, ice shield & vent takeoff',
  trade: 'roofing',
  category: 'Building takeoff',
  summary: 'Estimates architectural shingle bundles, synthetic underlayment, ice and water shield, drip edge, starter strip, ridge cap, vents, and coil nails.',
  fields,
  keywords: ['roofing', 'shingles', 'ice and water', 'drip edge', 'ridge cap', 'starter', 'vents', 'underlayment', 'nails'],
  run(input: CalcInput): CalcResult {
    const warnings: string[] = [];
    const p = readFields(input, fields, warnings);
    const area = p.n('roofAreaSqft');
    const eaveFt = p.n('eaveLengthFt');
    const ridgeFt = p.n('ridgeLengthFt');
    const iceSqft = p.n('iceShieldSqft');
    const vents = Math.round(p.n('ventsCount'));
    const w = 1 + p.n('waste') / 100;

    // 3 bundles per 100 sq ft square; ~100 lin ft starter per bundle; ~25 lin ft ridge cap per bundle; 10 ft drip edge
    const shingleBundles = ceil(((area / 100) * 3) * w);
    const underlaySqft = round(Math.max(0, area - iceSqft) * w, 1);
    const iceCov = round(iceSqft * w, 1);
    const dripPieces = eaveFt > 0 ? ceil((eaveFt * w) / 10) : 0;
    const starterBundles = eaveFt > 0 ? ceil((eaveFt * w) / 100) : 0;
    const ridgeBundles = ridgeFt > 0 ? ceil((ridgeFt * w) / 25) : 0;
    const nailBoxes = p.b('includeNails') ? ceil(area / 2200) : 0;

    if (area > 4500) {
      warnings.push('Large roof areas may require multiple deliveries, crane/hoist staging, and wind-uplift fastening checks.');
    }
    warnings.push('Confirm roof slope, attic intake-to-exhaust ventilation balance, and ice-damming protection requirements under NBC 9.26 and 9.19.');

    const labourHrs = round((area / 100) * 1.4 + (eaveFt + ridgeFt) * 0.02 + vents * 0.35, 1);

    const takeoff = compact([
      core('SHINGLE-ARCH', shingleBundles, { note: 'architectural shingle bundles (3/sq)' }),
      core('UNDERLAY-SYN', underlaySqft, { note: 'synthetic underlayment sq ft' }),
      core('ICE-WATER', iceCov, { note: 'ice and water shield sq ft' }),
      core('DRIP-EDGE', dripPieces, { note: '10 ft drip edge pieces' }),
      core('STARTER-STRIP', starterBundles, { note: 'starter strip bundles (~100 lf/bundle)' }),
      core('RIDGE-CAP', ridgeBundles, { note: 'hip/ridge cap bundles (~25 lf/bundle)' }),
      core('ROOF-VENT', vents),
      core('ROOF-NAILS', nailBoxes),
    ]);

    return {
      summary: [
        { label: 'Architectural shingles', value: `${shingleBundles} bundle${shingleBundles === 1 ? '' : 's'}`, emphasis: true },
        { label: 'Drip edge & starter', value: `${dripPieces} pcs drip · ${starterBundles} bundle${starterBundles === 1 ? '' : 's'} starter` },
        { label: 'Ridge cap & vents', value: `${ridgeBundles} bundle${ridgeBundles === 1 ? '' : 's'} cap · ${vents} vent${vents === 1 ? '' : 's'}` },
        { label: 'Roof area', value: `${fmt(area, 0)} sq ft (${fmt(area / 100, 1)} squares)` },
        { label: 'Roofing labour estimate', value: `${fmt(labourHrs, 1)} hours` },
      ],
      values: values({
        roof_area_sqft: round(area, 1),
        shingle_bundles: shingleBundles,
        underlay_sqft: underlaySqft,
        ice_water_sqft: iceCov,
        drip_edge_pcs: dripPieces,
        starter_bundles: starterBundles,
        ridge_cap_bundles: ridgeBundles,
        vents,
        nail_boxes: nailBoxes,
        est_labour_hours: labourHrs,
      }),
      takeoff,
      warnings,
      references: [
        'National Building Code roofing and attic/roof space venting provisions',
        'CSA A123.5 / ASTM D3462 asphalt shingle standards; quantities round up to whole bundles, lengths, and boxes',
      ],
    };
  },
};

