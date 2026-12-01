import { ceil, compact, core, fmt, free, numField, readFields, round, selField, boolField, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';

const fields: CalcField[] = [
  selField('supplyMaterial', 'Supply pipe material', 'pex', [['pex', 'PEX (1/2 in & 3/4 in)'], ['copper', 'Type M Copper (1/2 in & 3/4 in)']]),
  numField('supplyMainFt', '3/4 in trunk / main run', 'ft', 45, 0, 1000, 5, 'Main header or trunk length before branch splits.'),
  numField('supplyBranchFt', '1/2 in fixture branch runs', 'ft', 80, 0, 2000, 5, 'Total branch length feeding fixtures and shut-offs.'),
  numField('toilets', 'Toilets', undefined, 2, 0, 20, 1),
  numField('vanities', 'Vanity sinks / faucets', undefined, 2, 0, 20, 1),
  numField('kitchenSinks', 'Kitchen sinks / faucets', undefined, 1, 0, 10, 1),
  boolField('includeDwv', 'Include ABS DWV drain & stack takeoff', true),
  numField('dwv3InFt', '3 in ABS main drain / stack', 'ft', 35, 0, 500, 5),
  numField('dwv2InFt', '2 in ABS branch / trap arm', 'ft', 40, 0, 500, 5),
  numField('dwv15InFt', '1-1/2 in ABS trap / vent arm', 'ft', 30, 0, 500, 5),
  numField('waste', 'Pipe & fitting waste allowance', '%', 10, 0, 30, 1),
];

export const plumbingPipeTakeoff: Calculator = {
  id: 'plumbing-pipe-takeoff',
  name: 'Plumbing pipe & fixture takeoff',
  trade: 'plumbing',
  category: 'Mechanical takeoff',
  summary: 'Supply pipe (PEX or Type M copper), shut-off valves, fixtures, and optional ABS DWV drain pipe with waste allowance for residential and light commercial plumbing.',
  fields,
  keywords: ['plumbing', 'pipe', 'pex', 'copper', 'abs', 'dwv', 'drain', 'toilet', 'faucet', 'shutoff', 'takeoff'],
  run(input: CalcInput): CalcResult {
    const warnings: string[] = [];
    const p = readFields(input, fields, warnings);
    const w = 1 + p.n('waste') / 100;
    const mat = p.s('supplyMaterial');
    const trunkFt = p.n('supplyMainFt') * w;
    const branchFt = p.n('supplyBranchFt') * w;
    const toilets = Math.round(p.n('toilets'));
    const vanities = Math.round(p.n('vanities'));
    const kitchens = Math.round(p.n('kitchenSinks'));
    const totalFixtures = toilets + vanities + kitchens;
    // Rough fixture unit estimate (1.5 FU per toilet/kitchen sink, 1.0 FU per vanity)
    const estSupplyFu = round(toilets * 1.5 + vanities * 1 + kitchens * 1.5, 1);
    const shutoffs = totalFixtures * 2;
    const hangersEst = ceil((trunkFt + branchFt + (p.b('includeDwv') ? p.n('dwv3InFt') + p.n('dwv2InFt') + p.n('dwv15InFt') : 0)) / 6);

    const mainCode = mat === 'copper' ? 'CU-PIPE-3/4' : 'PEX-3/4';
    const branchCode = mat === 'copper' ? 'CU-PIPE-1/2' : 'PEX-1/2';

    const dwv3Ft = p.b('includeDwv') ? p.n('dwv3InFt') * w : 0;
    const dwv2Ft = p.b('includeDwv') ? p.n('dwv2InFt') * w : 0;
    const dwv15Ft = p.b('includeDwv') ? p.n('dwv15InFt') * w : 0;

    if (estSupplyFu > 24 && mat === 'pex') {
      warnings.push(`Estimated supply load is ${estSupplyFu} fixture units; verify whether a 1 in main or larger distribution manifold is required under the National Plumbing Code (NPC) or local code.`);
    }
    if (mat === 'copper') {
      warnings.push('Type M copper is priced per ft; confirm hard vs. annealed coil availability and solder/brazing or press fittings with your supplier.');
    }
    if (p.b('includeDwv')) {
      warnings.push('Verify DWV sizing, vent termination, and minimum drain slope (typically 1/4 in/ft for pipe 3 in or smaller, 1/8 in/ft for 4 in or larger where permitted) against NPC / provincial code.');
    }
    warnings.push('Pipe fittings (elbows, tees, couplings, rings/hangers) are estimated separately or need manual line items if your job requires specialty valves or traps.');

    const labourHrs = round((trunkFt + branchFt) * 0.04 + shutoffs * 0.25 + totalFixtures * 1.2 + (dwv3Ft + dwv2Ft + dwv15Ft) * 0.05, 1);

    const takeoff = compact([
      core(mainCode, trunkFt, { note: '3/4 in main/trunk with waste' }),
      core(branchCode, branchFt, { note: '1/2 in branch with waste' }),
      core('SHUTOFF-1/2', shutoffs, { note: 'hot & cold fixture stops' }),
      core('TOILET-STD', toilets),
      core('FAUCET-VANITY', vanities),
      core('FAUCET-KITCHEN', kitchens),
      core('ABS-3', dwv3Ft, { note: '3 in DWV with waste' }),
      core('ABS-2', dwv2Ft, { note: '2 in DWV with waste' }),
      core('ABS-1-1/2', dwv15Ft, { note: '1-1/2 in DWV with waste' }),
      free('Pipe hangers, supports & fittings allowance', hangersEst, 'ea', { labourClass: 'plumber', note: 'estimated ~1 per 6 ft of pipe run' }),
    ]);

    return {
      summary: [
        { label: '3/4 in supply run', value: `${fmt(trunkFt, 1)} ft (${mat === 'copper' ? 'Type M copper' : 'PEX'})`, emphasis: true },
        { label: '1/2 in supply run', value: `${fmt(branchFt, 1)} ft (${mat === 'copper' ? 'Type M copper' : 'PEX'})` },
        { label: 'Shut-off valves & fixtures', value: `${shutoffs} stops · ${totalFixtures} fixtures` },
        { label: 'Estimated supply load', value: `${fmt(estSupplyFu, 1)} fixture units` },
        { label: 'ABS DWV pipe', value: p.b('includeDwv') ? `${fmt(dwv3Ft + dwv2Ft + dwv15Ft, 1)} ft total` : 'Not included' },
        { label: 'Estimated plumbing labour', value: `${fmt(labourHrs, 1)} hours` },
      ],
      values: values({
        supply_main_ft: round(trunkFt, 2),
        supply_branch_ft: round(branchFt, 2),
        shutoffs,
        fixtures: totalFixtures,
        est_supply_fu: estSupplyFu,
        dwv_3in_ft: round(dwv3Ft, 2),
        dwv_2in_ft: round(dwv2Ft, 2),
        dwv_1_5in_ft: round(dwv15Ft, 2),
        est_labour_hours: labourHrs,
      }),
      takeoff,
      warnings,
      references: [
        'National Plumbing Code of Canada (NPC) / CSA B125 & CSA B181.1 (ABS DWV)',
        'Takeoff quantities include waste allowance and round whole units up to catalog pack units',
        'Confirm exact fixture unit counts, trap sizes, and venting rules with the local plumbing inspector',
      ],
    };
  },
};
