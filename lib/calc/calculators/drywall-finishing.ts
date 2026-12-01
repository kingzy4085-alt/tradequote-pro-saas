import { ceil, compact, core, fmt, numField, readFields, round, boolField, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';

const fields: CalcField[] = [
  numField('areaSqft', 'Drywall surface area to tape & finish', 'sq ft', 800, 32, 20000, 16),
  numField('cornerBeadFt', 'Outside corner length', 'ft', 80, 0, 2000, 4, '8 ft metal corner bead lengths are rounded up.'),
  numField('steelStudLf', 'Steel stud partition run (0 = none)', 'ft', 0, 0, 2000, 5, '10 ft 3-5/8 in steel studs when framing metal partitions.'),
  boolField('includeScrews', 'Include drywall screws box allowance', true),
  numField('waste', 'Material & compound waste', '%', 10, 0, 30, 1),
];

export const drywallFinishing: Calculator = {
  id: 'drywall-finishing',
  name: 'Drywall taping, mud & finishing estimator',
  trade: 'drywall',
  category: 'Building takeoff',
  summary: 'Estimates joint compound pails, paper tape rolls, metal corner bead, drywall screws, and optional 3-5/8 in steel studs for finishing and partition work.',
  fields,
  keywords: ['drywall', 'mud', 'joint compound', 'tape', 'corner bead', 'screws', 'steel stud', 'taping', 'finishing'],
  run(input: CalcInput): CalcResult {
    const warnings: string[] = [];
    const p = readFields(input, fields, warnings);
    const area = p.n('areaSqft');
    const cornerFt = p.n('cornerBeadFt');
    const steelLf = p.n('steelStudLf');
    const w = 1 + p.n('waste') / 100;

    // ~1 pail (17 L) per ~650 sq ft for multi-coat taping/finishing; ~1 roll (250 ft) per ~550 sq ft
    const mudPails = ceil(((area / 650) * w));
    const tapeRolls = ceil(((area / 550) * w));
    const cornerBeads = cornerFt > 0 ? ceil((cornerFt * w) / 8) : 0;
    const screwBoxes = p.b('includeScrews') ? ceil(((area / 1000) * w)) : 0;
    const steelStuds = steelLf > 0 ? ceil(((steelLf / 1.33) * w) / 10) : 0;

    if (area > 4000) {
      warnings.push('Large drywall areas benefit from staged compound deliveries and level-of-finish (GA-214 / NBC) verification with lighting conditions.');
    }
    warnings.push('Sanding sponges, pole sander paper, and moisture-resistant / Type X board selection are checked separately.');

    const labourHrs = round(area * 0.035 + cornerBeads * 0.15 + steelStuds * 0.25, 1);

    const takeoff = compact([
      core('MUD-17L', mudPails, { note: '17 L all-purpose joint compound pails' }),
      core('TAPE-PAPER', tapeRolls, { note: '250 ft paper joint tape rolls' }),
      core('CORNER-BEAD', cornerBeads, { note: '8 ft metal corner bead lengths' }),
      core('SCREWS-DRYWALL', screwBoxes),
      core('STEEL-STUD-3-5/8', steelStuds, { note: '10 ft steel studs (~16 in spacing)' }),
    ]);

    return {
      summary: [
        { label: 'Joint compound (17 L)', value: `${mudPails} pail${mudPails === 1 ? '' : 's'}`, emphasis: true },
        { label: 'Paper tape (250 ft)', value: `${tapeRolls} roll${tapeRolls === 1 ? '' : 's'}` },
        { label: 'Corner bead (8 ft)', value: `${cornerBeads} length${cornerBeads === 1 ? '' : 's'}` },
        { label: 'Drywall screws', value: p.b('includeScrews') ? `${screwBoxes} box${screwBoxes === 1 ? '' : 'es'}` : 'Not included' },
        { label: 'Finishing & framing labour', value: `${fmt(labourHrs, 1)} hours` },
      ],
      values: values({
        area_sqft: round(area, 1),
        mud_pails_17l: mudPails,
        tape_rolls: tapeRolls,
        corner_beads_8ft: cornerBeads,
        screw_boxes: screwBoxes,
        steel_studs_10ft: steelStuds,
        est_labour_hours: labourHrs,
      }),
      takeoff,
      warnings,
      references: [
        'NBC 2020 Section 9.29 (Interior finish) & Gypsum Association GA-214 finishing level guidance',
        'Quantities round up to whole pails, rolls, lengths, and boxes in the catalog',
      ],
    };
  },
};
