import { ceil, compact, core, fmt, numField, readFields, round, boolField, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';

const fields: CalcField[] = [
  numField('debrisCuYd', 'Estimated debris / demo volume', 'cu yd', 12, 0, 500, 2),
  numField('excavationDays', 'Mini excavator days', 'days', 1, 0, 60, 0.5),
  numField('scissorDays', '19 ft scissor lift days', 'days', 0, 0, 60, 0.5),
  numField('scaffoldWeeks', 'Scaffold frame set weeks', 'weeks', 0, 0, 52, 1),
  boolField('includeToilet', 'Include monthly site toilet rental', false),
  numField('months', 'Project duration for site services', 'months', 1, 1, 24, 1),
];

export const siteHaulEquipment: Calculator = {
  id: 'site-haul-equipment',
  name: 'Site bin haul & equipment rental estimator',
  trade: 'general',
  category: 'Site logistics',
  summary: 'Estimates 20 yd roll-off bin hauls, mini excavator days, scissor lift days, scaffold weeks, and site toilet rental for job-site general conditions.',
  fields,
  keywords: ['general', 'bin', 'haul', 'excavator', 'scissor lift', 'scaffold', 'rental', 'site', 'debris'],
  run(input: CalcInput): CalcResult {
    const warnings: string[] = [];
    const p = readFields(input, fields, warnings);
    const debrisYd = p.n('debrisCuYd');
    const exDays = p.n('excavationDays');
    const liftDays = p.n('scissorDays');
    const scaffWeeks = p.n('scaffoldWeeks');
    const months = Math.max(1, Math.round(p.n('months')));

    // 20 yd bin practical load ~15 cu yd before overflowing/weight limits
    const binHauls = debrisYd > 0 ? ceil(debrisYd / 15) : 0;
    const toiletMonths = p.b('includeToilet') ? months : 0;

    if (debrisYd > 60) {
      warnings.push('Large debris volumes may face municipal tonnage/weight limits per haul; confirm landfill/disposal rules.');
    }
    if (exDays > 0) {
      warnings.push('Confirm operator hours, delivery/pickup fees, and underground utility locates (Sask 1st Call / provincial locate service) before excavating.');
    }
    if (scaffWeeks > 0 || liftDays > 0) {
      warnings.push('Ensure fall protection, firm ground/slab bearing, and provincial OHS inspection requirements are met for elevated work.');
    }

    const totalUnits = binHauls + ceil(exDays) + ceil(liftDays) + ceil(scaffWeeks) + toiletMonths;

    const takeoff = compact([
      core('BIN-20YD', binHauls, { note: `~15 cu yd practical load per haul (${fmt(debrisYd, 0)} cu yd est.)` }),
      core('MINI-EX-DAY', exDays),
      core('SCISSOR-LIFT-DAY', liftDays),
      core('SCAFFOLD-WEEK', scaffWeeks),
      core('TOILET-RENTAL', toiletMonths),
    ]);

    return {
      summary: [
        { label: '20 yd bin hauls', value: `${binHauls} haul${binHauls === 1 ? '' : 's'}`, emphasis: true },
        { label: 'Mini excavator rental', value: `${fmt(exDays, 1)} day(s)` },
        { label: 'Scissor lift rental', value: `${fmt(liftDays, 1)} day(s)` },
        { label: 'Scaffold rental', value: `${fmt(scaffWeeks, 0)} week(s)` },
        { label: 'Site toilet rental', value: toiletMonths > 0 ? `${toiletMonths} month(s)` : 'Not included' },
      ],
      values: values({
        bin_hauls: binHauls,
        excavator_days: exDays,
        scissor_lift_days: liftDays,
        scaffold_weeks: scaffWeeks,
        toilet_months: toiletMonths,
        total_line_units: totalUnits,
      }),
      takeoff,
      warnings,
      references: [
        'Provincial OHS regulations & underground utility locate requirements prior to excavation or elevated work',
        'Rental quantities round up to whole billing units (hauls, days, weeks, months)',
      ],
    };
  },
};
