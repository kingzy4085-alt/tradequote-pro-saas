import { ceil, compact, core, fmt, free, numField, readFields, round, selField, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';

const fields: CalcField[] = [
  numField('areaSqft', 'Conditioned zone / room area', 'sq ft', 400, 50, 10000, 25),
  numField('ceilingFt', 'Ceiling height', 'ft', 8, 7, 20, 0.5),
  selField('application', 'Space / duct application', 'branch_room', [
    ['branch_room', 'Room / zone supply branch (6 in / 7 in round)'],
    ['trunk_zone', 'Zone trunk / main distribution'],
    ['bath_exhaust', 'Bathroom exhaust fan run'],
  ]),
  numField('branchRuns', 'Supply branches / registers', undefined, 2, 1, 30, 1),
  numField('ductLengthFt', 'Duct run length per branch', 'ft', 20, 5, 200, 5),
  numField('targetCfm', 'Target airflow (optional override, 0 = auto)', 'CFM', 0, 0, 5000, 25, 'Set above 0 to specify exact required CFM; 0 estimates from area and application.'),
  numField('waste', 'Duct & sheet-metal waste', '%', 10, 0, 30, 1),
];

export const hvacAirflowDuct: Calculator = {
  id: 'hvac-airflow-duct',
  name: 'HVAC airflow (CFM) & duct takeoff',
  trade: 'hvac',
  category: 'Mechanical takeoff',
  summary: 'Estimates required airflow (CFM), round branch duct lengths, supply registers, and mechanical/sheet-metal labour for HVAC zone takeoffs.',
  fields,
  keywords: ['hvac', 'cfm', 'airflow', 'duct', 'register', 'furnace', 'heat pump', 'sheet metal', 'ventilation'],
  run(input: CalcInput): CalcResult {
    const warnings: string[] = [];
    const p = readFields(input, fields, warnings);
    const area = p.n('areaSqft');
    const ceilH = p.n('ceilingFt');
    const app = p.s('application');
    const branches = Math.round(p.n('branchRuns'));
    const runLen = p.n('ductLengthFt');
    const overrideCfm = p.n('targetCfm');
    const w = 1 + p.n('waste') / 100;

    // Baseline CFM estimate: ~0.75 CFM/sq ft for typical rooms/zones, or 1 CFM/sq ft for higher load
    const autoCfm = app === 'bath_exhaust' ? Math.max(50, ceil(area * 1.0)) : round(area * 0.75, 0);
    const cfm = overrideCfm > 0 ? round(overrideCfm, 0) : autoCfm;
    const cfmPerBranch = cfm / Math.max(1, branches);
    const totalDuctFt = round(branches * runLen * w, 1);

    // At ~500-700 FPM duct velocity: 6 in round (~0.196 sq ft) handles ~100-135 CFM; 7 in round (~0.267 sq ft) handles ~135-180 CFM
    const use7In = cfmPerBranch > 125;
    const ductCode = app === 'bath_exhaust' ? 'DUCT-6IN' : use7In ? 'DUCT-7IN' : 'DUCT-6IN';
    const ductSizeLabel = ductCode === 'DUCT-7IN' ? '7 in round galvanized duct' : '6 in round galvanized duct';

    if (cfmPerBranch > 180 && app !== 'bath_exhaust') {
      warnings.push(`Per-branch airflow is ~${round(cfmPerBranch, 0)} CFM, which exceeds typical 7 in round branch capacity (~180 CFM at moderate velocity); consider splitting branches or using larger trunk/rectangular ducting.`);
    }
    if (cfm > 1200) {
      warnings.push('Total airflow exceeds 1,200 CFM; verify equipment tonnage, static pressure budget, and CSA F280 / ASHRAE 62.2 requirements.');
    }
    if (ceilH > 10) {
      warnings.push('Ceiling heights above 10 ft increase room volume and stratification; confirm throw and diffuser selection.');
    }
    warnings.push('Duct fittings (takeoffs, elbows, boots, dampers, and sealants) are included as an allowance; larger trunk/flex duct codes are not in the core catalog.');

    const labourHrs = round(totalDuctFt * 0.06 + branches * 0.5 + (app === 'bath_exhaust' ? branches * 1.0 : 0), 1);
    const fittingsCount = branches * 3;

    const takeoff = compact([
      core(ductCode, totalDuctFt, { note: `${ductSizeLabel} with ${p.n('waste')}% waste` }),
      app === 'bath_exhaust'
        ? core('BATH-FAN', branches, { note: 'exhaust fan units' })
        : core('REGISTER', branches, { note: 'supply registers' }),
      free('Duct boots, elbows, takeoffs & mastic/tape allowance', fittingsCount, 'ea', { labourClass: 'sheet_metal', note: 'estimated 3 fitting/seal items per run' }),
    ]);

    return {
      summary: [
        { label: 'Estimated airflow', value: `${fmt(cfm, 0)} CFM (${fmt(cfmPerBranch, 0)} CFM/branch)`, emphasis: true },
        { label: 'Recommended branch duct', value: `${ductSizeLabel} (${fmt(totalDuctFt, 1)} ft total)` },
        { label: 'Outlets / fans', value: app === 'bath_exhaust' ? `${branches} exhaust fan(s)` : `${branches} supply register(s)` },
        { label: 'Room volume', value: `${fmt(area * ceilH, 0)} cu ft` },
        { label: 'Sheet-metal / HVAC labour', value: `${fmt(labourHrs, 1)} hours` },
      ],
      values: values({
        cfm,
        cfm_per_branch: round(cfmPerBranch, 1),
        total_duct_ft: totalDuctFt,
        branches,
        duct_size_in: ductCode === 'DUCT-7IN' ? 7 : 6,
        est_labour_hours: labourHrs,
      }),
      takeoff,
      warnings,
      references: [
        'CSA F280 (Residential heating/cooling load) & ASHRAE 62.2 / NBC Section 9.32 (Ventilation)',
        'Rule-of-thumb branch sizing assumes ~500-700 FPM velocity for 6 in (~100-135 CFM) and 7 in (~135-180 CFM) round duct',
        'Perform a formal room-by-room heat loss/gain and duct static pressure calculation for final equipment sizing',
      ],
    };
  },
};
