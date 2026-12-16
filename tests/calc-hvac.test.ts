import { describe, expect, it } from 'vitest';
import { CALCULATORS, defaultInput, runCalculator } from '@/lib/calc/registry';
const IDS = ['heat-loss','ac-replacement','heat-pump-replacement','mini-split-installation','round-duct-takeoff','register-takeoff','bath-fan-installation','hrv-installation','thermostat-replacement','refrigerant-lineset'];
describe('HVAC calculator batch', () => {
  it('registers the HVAC calculators', () => expect(CALCULATORS.filter(c => c.trade === 'hvac').map(c => c.id)).toEqual(expect.arrayContaining(IDS)));
  it.each(IDS)('%s runs on defaults', id => { const c=CALCULATORS.find(x=>x.id===id)!; const r=runCalculator(id,defaultInput(c)); expect(r).not.toBeNull(); expect(r!.summary.length).toBeGreaterThan(0); expect(r!.takeoff.length).toBeGreaterThan(0); });
});
