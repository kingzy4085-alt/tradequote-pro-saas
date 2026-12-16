import { describe, expect, it } from 'vitest';
import { CALCULATORS, defaultInput, runCalculator } from '@/lib/calc/registry';
const IDS=["site-services-setup","waste-bin-rental","portable-toilet-rental","scaffold-rental","scissor-lift-rental","boom-lift-rental","mini-excavator-rental","interior-access-package","exterior-access-package","demolition-site-package"];
describe('General calculator batch',()=>{
 it('registers the General calculators',()=>expect(CALCULATORS.filter(c=>c.trade==='general').map(c=>c.id)).toEqual(expect.arrayContaining(IDS)));
 it.each(IDS)('%s runs on defaults',id=>{const c=CALCULATORS.find(x=>x.id===id)!;const r=runCalculator(id,defaultInput(c));expect(r).not.toBeNull();expect(r!.summary.length).toBeGreaterThan(0);expect(r!.takeoff.length).toBeGreaterThan(0);});
});


