import { describe, expect, it } from 'vitest';
import { getCalculator, runCalculator } from '@/lib/calc/registry';
import { CORE_ITEMS } from '@/lib/costbook/codes';

const NEW_TRADE_IDS = [
  'plumbing-pipe-takeoff',
  'hvac-airflow-duct',
  'floor-joist-takeoff',
  'drywall-finishing',
  'attic-wall-insulation',
  'concrete-steps-rebar',
  'roof-flashing-venting',
  'exterior-trim-paint',
  'tile-subfloor-takeoff',
  'site-haul-equipment',
] as const;

function run(id: string, input: Record<string, number | string | boolean> = {}) {
  const res = runCalculator(id, input);
  if (!res) throw new Error(`Missing calculator: ${id}`);
  return res;
}

describe('new multi-trade calculators (10 trades)', () => {
  it('registers all 10 new calculators with valid summary, values, and catalog-aligned takeoff lines', () => {
    for (const id of NEW_TRADE_IDS) {
      const calc = getCalculator(id);
      expect(calc, `registry entry for ${id}`).toBeDefined();
      expect(calc!.fields.length).toBeGreaterThan(0);

      const res = run(id);
      expect(res.summary.filter((s) => s.emphasis).length, id).toBe(1);
      expect(res.summary[0].emphasis, id).toBe(true);
      expect(res.takeoff.length, id).toBeGreaterThan(0);
      expect(res.references.length, id).toBeGreaterThan(0);

      for (const line of res.takeoff) {
        expect(line.quantity, `${id}:${line.description}`).toBeGreaterThan(0);
        if (line.code) {
          expect(CORE_ITEMS[line.code], `CORE_ITEMS.${line.code}`).toBeDefined();
          expect(line.unit, `${id}:${line.code}`).toBe(CORE_ITEMS[line.code].unit);
        } else {
          expect(line.description.length).toBeGreaterThan(3);
        }
      }
    }
  });

  it('clamps extreme out-of-range inputs cleanly without throwing', () => {
    for (const id of NEW_TRADE_IDS) {
      const calc = getCalculator(id)!;
      const extremeInput: Record<string, number | string | boolean> = {};
      for (const f of calc.fields) {
        if (f.type === 'number') {
          extremeInput[f.key] = (f.max ?? 1000) * 10;
        } else if (f.type === 'select') {
          extremeInput[f.key] = '__invalid_option__';
        } else if (f.type === 'boolean') {
          extremeInput[f.key] = true;
        }
      }
      const res = run(id, extremeInput);
      expect(res.warnings.length, `${id} extreme warnings`).toBeGreaterThan(0);
      expect(res.takeoff.length, `${id} extreme takeoff`).toBeGreaterThan(0);
    }
  });

  it('switches plumbing supply pipe between PEX and Type M copper and toggles DWV', () => {
    const pexRes = run('plumbing-pipe-takeoff', { supplyMaterial: 'pex', includeDwv: false });
    expect(pexRes.takeoff.some((t) => t.code === 'PEX-3/4')).toBe(true);
    expect(pexRes.takeoff.some((t) => t.code === 'PEX-1/2')).toBe(true);
    expect(pexRes.takeoff.some((t) => t.code === 'ABS-3')).toBe(false);

    const cuRes = run('plumbing-pipe-takeoff', { supplyMaterial: 'copper', includeDwv: true, dwv3InFt: 40 });
    expect(cuRes.takeoff.some((t) => t.code === 'CU-PIPE-3/4')).toBe(true);
    expect(cuRes.takeoff.some((t) => t.code === 'CU-PIPE-1/2')).toBe(true);
    expect(cuRes.takeoff.some((t) => t.code === 'ABS-3')).toBe(true);
  });

  it('selects 7 in round duct on high per-branch CFM and bath fan for bath exhaust', () => {
    const highCfm = run('hvac-airflow-duct', { application: 'branch_room', branchRuns: 2, targetCfm: 320, ductLengthFt: 25, waste: 0 });
    expect(highCfm.takeoff.some((t) => t.code === 'DUCT-7IN' && t.quantity === 50)).toBe(true);
    expect(highCfm.takeoff.some((t) => t.code === 'REGISTER' && t.quantity === 2)).toBe(true);

    const bath = run('hvac-airflow-duct', { application: 'bath_exhaust', branchRuns: 2, areaSqft: 80, ductLengthFt: 15, waste: 0 });
    expect(bath.takeoff.some((t) => t.code === 'BATH-FAN' && t.quantity === 2)).toBe(true);
  });

  it('calculates floor joists, subfloor sheets, and nails with waste', () => {
    const res = run('floor-joist-takeoff', { spanFt: 12, runFt: 24, spacing: '16', joistSize: '2x10', subfloor: true, waste: 0 });
    expect(res.takeoff.some((t) => t.code === 'LUMBER-2X10-12' && t.quantity >= 19)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'PLY-3/4-TG' && t.quantity === 9)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'NAILS-FRAMING')).toBe(true);
  });

  it('calculates drywall finishing materials and optional steel studs', () => {
    const res = run('drywall-finishing', { areaSqft: 1300, cornerBeadFt: 40, steelStudLf: 40, includeScrews: true, waste: 0 });
    expect(res.takeoff.some((t) => t.code === 'MUD-17L' && t.quantity === 2)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'CORNER-BEAD' && t.quantity === 5)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'STEEL-STUD-3-5/8')).toBe(true);
  });

  it('calculates batt R-value, blown R-50, poly vapour barrier, and XPS sheets', () => {
    const res = run('attic-wall-insulation', { battAreaSqft: 500, battRValue: 'R22', blownR50Sqft: 800, xpsSqft: 64, includePoly: true, waste: 0 });
    expect(res.takeoff.some((t) => t.code === 'INSUL-BATT-R22' && t.quantity === 500)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'INSUL-BLOWN-R50' && t.quantity === 800)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'POLY-6MIL' && t.quantity === 1300)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'XPS-2IN' && t.quantity === 2)).toBe(true);
  });

  it('supports both ready-mix m3 and 30 kg bagged concrete with rebar and gravel base', () => {
    const readyMix = run('concrete-steps-rebar', { lengthFt: 10, widthFt: 6, thicknessIn: 6, stepsCount: 2, mixMpa: '32', useBags: false, gravelBaseIn: 4, rebarLengthM: 20, waste: 0 });
    expect(readyMix.takeoff.some((t) => t.code === 'CONC-32MPA')).toBe(true);
    expect(readyMix.takeoff.some((t) => t.code === 'REBAR-10M' && t.quantity === 20)).toBe(true);
    expect(readyMix.takeoff.some((t) => t.code === 'GRAVEL-BASE')).toBe(true);

    const bagged = run('concrete-steps-rebar', { lengthFt: 4, widthFt: 3, thicknessIn: 4, stepsCount: 0, useBags: true, gravelBaseIn: 0, rebarLengthM: 0, waste: 0 });
    expect(bagged.takeoff.some((t) => t.code === 'CONC-BAG-30KG')).toBe(true);
  });

  it('calculates roofing bundles, underlayment, ice shield, drip edge, starter, ridge cap, vents, and nails', () => {
    const res = run('roof-flashing-venting', { roofAreaSqft: 1000, eaveLengthFt: 100, ridgeLengthFt: 25, iceShieldSqft: 200, ventsCount: 3, includeNails: true, waste: 0 });
    expect(res.takeoff.some((t) => t.code === 'SHINGLE-ARCH' && t.quantity === 30)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'UNDERLAY-SYN' && t.quantity === 800)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'ICE-WATER' && t.quantity === 200)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'DRIP-EDGE' && t.quantity === 10)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'STARTER-STRIP' && t.quantity === 1)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'RIDGE-CAP' && t.quantity === 1)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'ROOF-VENT' && t.quantity === 3)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'ROOF-NAILS' && t.quantity === 1)).toBe(true);
  });

  it('calculates exterior/interior/ceiling paint cans, primer, and caulk', () => {
    const res = run('exterior-trim-paint', { surfaceType: 'exterior', areaSqft: 700, coats: 2, includePrimer: true, caulkTubes: 6, waste: 0 });
    expect(res.takeoff.some((t) => t.code === 'PAINT-EXT' && t.quantity === 4)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'PRIMER' && t.quantity === 2)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'CAULK' && t.quantity === 6)).toBe(true);
  });

  it('calculates tile mortar/grout vs. plank/underlayment flooring takeoffs', () => {
    const tileRes = run('tile-subfloor-takeoff', { areaSqft: 110, material: 'tile', waste: 0 });
    expect(tileRes.takeoff.some((t) => t.code === 'FLOOR-TILE' && t.quantity === 110)).toBe(true);
    expect(tileRes.takeoff.some((t) => t.code === 'THINSET-23KG' && t.quantity === 2)).toBe(true);
    expect(tileRes.takeoff.some((t) => t.code === 'GROUT-10KG' && t.quantity === 1)).toBe(true);

    const lvpRes = run('tile-subfloor-takeoff', { areaSqft: 200, material: 'lvp', includeUnderlay: true, waste: 0 });
    expect(lvpRes.takeoff.some((t) => t.code === 'FLOOR-LVP' && t.quantity === 200)).toBe(true);
    expect(lvpRes.takeoff.some((t) => t.code === 'UNDERLAY-FOAM' && t.quantity === 200)).toBe(true);
  });

  it('calculates 20 yd bin hauls and equipment rentals', () => {
    const res = run('site-haul-equipment', { debrisCuYd: 32, excavationDays: 2, scissorDays: 3, scaffoldWeeks: 1, includeToilet: true, months: 2 });
    expect(res.takeoff.some((t) => t.code === 'BIN-20YD' && t.quantity === 3)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'MINI-EX-DAY' && t.quantity === 2)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'SCISSOR-LIFT-DAY' && t.quantity === 3)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'SCAFFOLD-WEEK' && t.quantity === 1)).toBe(true);
    expect(res.takeoff.some((t) => t.code === 'TOILET-RENTAL' && t.quantity === 2)).toBe(true);
  });
});
