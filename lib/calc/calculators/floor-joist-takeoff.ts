import { ceil, compact, core, fmt, free, numField, readFields, round, selField, boolField, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';

const fields: CalcField[] = [
  numField('spanFt', 'Joist span', 'ft', 12, 4, 24, 0.5, 'Clear span between supports.'),
  numField('runFt', 'Floor / framing run length', 'ft', 32, 4, 200, 1, 'Length along which joists are spaced.'),
  selField('spacing', 'Joist spacing', '16', [
    ['12', '12 in on centre'],
    ['16', '16 in on centre'],
    ['24', '24 in on centre'],
  ]),
  selField('joistSize', 'Joist member size', '2x10', [
    ['2x8', '2 x 8 (12 ft stock)'],
    ['2x10', '2 x 10 (12 ft stock)'],
    ['2x12', '2 x 12 (12 ft stock)'],
  ]),
  boolField('subfloor', 'Include 3/4 in T&G plywood subfloor', true),
  numField('waste', 'Lumber & sheet waste', '%', 10, 0, 25, 1),
];

export const floorJoistTakeoff: Calculator = {
  id: 'floor-joist-takeoff',
  name: 'Floor joist & subfloor takeoff',
  trade: 'carpentry',
  category: 'Building takeoff',
  summary: 'Estimates floor joists, rim/band lumber, 3/4 in T&G plywood subfloor, framing nails, and joist hangers for wood-frame floors.',
  fields,
  keywords: ['carpentry', 'framing', 'joists', 'subfloor', 'plywood', '2x8', '2x10', '2x12', 'span', 'floor'],
  run(input: CalcInput): CalcResult {
    const warnings: string[] = [];
    const p = readFields(input, fields, warnings);
    const span = p.n('spanFt');
    const run = p.n('runFt');
    const sp = Number(p.s('spacing'));
    const size = p.s('joistSize');
    const w = 1 + p.n('waste') / 100;

    const joistLines = ceil((run * 12) / sp) + 1;
    const piecesPerJoistLine = ceil(span / 12);
    const joistsNeeded = ceil(joistLines * piecesPerJoistLine * w);

    const rimLf = (span * 2 + run * 2) * w;
    const rimPieces = ceil(rimLf / 12);

    const joistCode = size === '2x8' ? 'LUMBER-2X8-12' : size === '2x12' ? 'LUMBER-2X12-12' : 'LUMBER-2X10-12';
    const areaSqft = span * run;
    const subfloorSheets = p.b('subfloor') ? ceil((areaSqft * w) / 32) : 0;
    const hangers = joistLines * 2;
    const nailsBoxes = (joistsNeeded * 6 + rimPieces * 6 + subfloorSheets * 45) / 2000;

    if (span > 16 && size === '2x8') {
      warnings.push('2 x 8 joists spanning over 16 ft often exceed allowable deflection or span limits; verify against NBC 9.23.4 span tables or structural design.');
    }
    if (sp === 24) {
      warnings.push('24 in joist spacing requires subfloor thickness and fastening compliant with NBC 9.23.14 / 9.23.15.');
    }
    warnings.push('Joist hangers, bridging/blocking, and beams/posts are estimated as allowances; confirm structural member sizes with drawings.');

    const labourHrs = round(areaSqft * 0.035 + (p.b('subfloor') ? areaSqft * 0.02 : 0), 1);

    const takeoff = compact([
      core(joistCode, joistsNeeded, { note: `${size.replace('x', ' x ')} joists (12 ft stock)` }),
      core(joistCode, rimPieces, { note: 'rim / band joist stock (12 ft)' }),
      core('PLY-3/4-TG', subfloorSheets, { note: '3/4 in T&G subfloor (4 x 8)' }),
      core('NAILS-FRAMING', nailsBoxes),
      free('Joist hangers & fastener allowance', hangers, 'ea', { labourClass: 'carpenter', note: 'estimated 2 hangers per joist line' }),
    ]);

    return {
      summary: [
        { label: 'Joist stock needed', value: `${joistsNeeded} pcs (${size.replace('x', ' x ')} x 12 ft)`, emphasis: true },
        { label: 'Rim / band pieces', value: `${rimPieces} pcs (${fmt(rimLf, 0)} lin ft w/ waste)` },
        { label: '3/4 in T&G subfloor', value: p.b('subfloor') ? `${subfloorSheets} sheets (4 x 8)` : 'Not included' },
        { label: 'Framing area', value: `${fmt(areaSqft, 0)} sq ft` },
        { label: 'Carpentry labour estimate', value: `${fmt(labourHrs, 1)} hours` },
      ],
      values: values({
        joists_pcs: joistsNeeded,
        rim_pcs: rimPieces,
        subfloor_sheets: subfloorSheets,
        area_sqft: round(areaSqft, 1),
        est_labour_hours: labourHrs,
      }),
      takeoff,
      warnings,
      references: [
        'NBC 2020 Section 9.23 (Wood-frame construction), 9.23.4 floor joists, 9.23.14-9.23.15 subflooring',
        'Whole sheets, lumber pieces, and nail boxes round up to catalog pack units',
      ],
    };
  },
};
