import { describe, expect, it } from 'vitest';
import { CALCULATORS, defaultInput, runCalculator } from '@/lib/calc/registry';

const IDS = ['water-heater-sizing', 'pex-water-supply', 'copper-water-supply', 'abs-dwv-takeoff', 'toilet-replacement', 'vanity-faucet-replacement', 'kitchen-faucet-replacement', 'sump-pump-installation', 'backwater-valve-installation', 'laundry-outdoor-rough-in'];

describe('Plumbing calculator batch', () => {
  it('registers the Plumbing calculators', () => {
    expect(CALCULATORS.filter((c) => c.trade === 'plumbing').map((c) => c.id)).toEqual(expect.arrayContaining(IDS));
  });
  it.each(IDS)('%s runs on defaults and returns takeoff lines', (id) => {
    const calc = CALCULATORS.find((c) => c.id === id)!;
    const out = runCalculator(id, defaultInput(calc));
    expect(out).not.toBeNull();
    expect(out!.summary.length).toBeGreaterThan(0);
    expect(out!.takeoff.length).toBeGreaterThan(0);
    expect(out!.takeoff.every((x) => Number.isFinite(x.quantity) && x.quantity > 0)).toBe(true);
  });
  it('PEX takeoff includes pipe, rings and shut-offs', () => {
    const out = runCalculator('pex-water-supply', {});
    expect(out?.takeoff.map((x) => x.code)).toEqual(expect.arrayContaining(['PEX-1/2', 'PEX-3/4', 'PEX-CRIMP-RING-1-2-100PK', 'SHUTOFF-1/2']));
  });
});
