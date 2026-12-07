// tests/trade-calculators.test.ts  - one check per calculator (run: npm test)
import { describe, it, expect } from 'vitest';
import * as c from '../lib/calc/trade-calculators';

describe('tax', () => {
  it('SK 11% on materials+labour, PST on materials only', () => {
    const r = c.salesTax('SK', 1000, 1000);
    expect(r.detail.gst).toBe(100); expect(r.detail.pst).toBe(60); expect(r.value).toBe(160);
  });
  it('ON 13% HST', () => expect(c.salesTax('ON', 1000, 0).value).toBe(130));
  it('QC 14.975%', () => expect(c.salesTax('QC', 1000, 0).value).toBe(149.75));
  it('all 13 provinces present', () => expect(Object.keys(c.PROVINCIAL_TAX_2026)).toHaveLength(13));
});
describe('shared', () => {
  it('lineTotal', () => expect(c.lineTotal(2, 100, 1, 50, 25).value).toBe(375));
  it('burdenedRate', () => expect(c.burdenedRate(40, 25).value).toBe(50));
  it('markupFromMargin 20% -> 25%', () => expect(c.markupFromMargin(20).value).toBe(25));
});
describe('electrical', () => {
  it('voltageDrop', () => expect(c.voltageDrop(240, 40, 30, 1.3).value).toBeCloseTo(1.3, 1));
  it('amps 1ph', () => expect(c.amps(9.6, 240).value).toBe(40));
  it('transformerKva', () => expect(c.transformerKva(100, 600, 3, 0).value).toBeCloseTo(103.92, 1));
  it('conduitFill flags over 40%', () => expect(c.conduitFill([100, 100], 400).note).toMatch(/Over/));
  it('dwellingBasicLoad', () => expect(c.dwellingBasicLoad(150, 90, 5000, 90, 1000).detail.watts).toBe(6000));
});
describe('hvac', () => {
  it('btuToTons', () => expect(c.btuToTons(36000).value).toBe(3));
  it('sensibleCfm', () => expect(c.sensibleCfm(21600, 20).value).toBe(1000));
  it('ductVelocity round 10"', () => expect(c.ductVelocity(400, 10).value).toBeCloseTo(733.4, 0));
  it('heatLossQuick note', () => expect(c.heatLossQuick(2000, 0.1, 70, -30).note).toMatch(/F280/));
  it('refrigerantAdjust', () => expect(c.refrigerantAdjust(10, 0.6).value).toBe(6));
});
describe('plumbing', () => {
  it('fixtureUnits', () => expect(c.fixtureUnits([{ count: 2, units: 4 }, { count: 1, units: 1.5 }]).value).toBe(9.5));
  it('pipeVolume', () => expect(c.pipeVolume(20, 10).value).toBeCloseTo(3.14, 1));
  it('slopeDrop 2%', () => expect(c.slopeDrop(10, 2).value).toBe(200));
  it('tanklessFlow', () => expect(c.tanklessFlow(199000, 70).value).toBeCloseTo(5.4, 1));
});
describe('carpentry', () => {
  it('studs', () => expect(c.studs(4, 400).value).toBe(11));
  it('drywallSheets', () => expect(c.drywallSheets(29.7, 2.97, 0).value).toBe(10));
  it('roofSquares 6/12', () => expect(c.roofSquares(1000, 6, 12, 0).value).toBeCloseTo(11.18, 1));
  it('joists', () => expect(c.joists(4, 400).value).toBe(11));
  it('deckBoards', () => expect(c.deckBoards(10).value).toBeGreaterThan(0));
});
describe('general', () => {
  it('concreteM3', () => expect(c.concreteM3(10, 10, 100, 0).value).toBe(10));
  it('paintLitres', () => expect(c.paintLitres(50, 2, 10).value).toBe(10));
  it('holdback 10%', () => expect(c.holdback(100000).value).toBe(10000));
  it('subMarkup', () => expect(c.subMarkup([1000, 1000], 10).value).toBe(2200));
});
