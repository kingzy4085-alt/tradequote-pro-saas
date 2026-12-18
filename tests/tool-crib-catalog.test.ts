// The tool crib starter list: what is in it, the tool numbers it hands out, and that every tool it adds
// is a record the tool crib accepts as it is.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ToolCribStocker from '@/components/tool-crib-stocker';
import { getModule } from '@/lib/modules';
import { CRIB_CATALOG, CRIB_TOOL_COUNT, cribNote, nextToolNumbers } from '@/lib/tool-crib-catalog';
import { parseRecord } from '@/lib/validation';

const tools = CRIB_CATALOG.flatMap((c) => c.tools);

describe('tool crib starter list', () => {
  it('covers the gear a company supplies, by category', () => {
    expect(CRIB_CATALOG.map((c) => c.key)).toEqual(['cordless', 'heavy', 'electrical', 'mechanical', 'test', 'access', 'site-power', 'safety']);
    expect(CRIB_TOOL_COUNT).toBe(tools.length);
    expect(CRIB_TOOL_COUNT).toBeGreaterThanOrEqual(80);
    for (const c of CRIB_CATALOG) expect(c.tools.length, c.label).toBeGreaterThanOrEqual(8);
  });

  it('has no duplicate tools', () => {
    expect(new Set(tools.map((t) => t.name.toLowerCase())).size).toBe(tools.length);
  });

  it('stocks the lockout gear a LOTO permit calls for', () => {
    const names = tools.map((t) => t.name).join('\n');
    for (const want of ['Group lockout box', 'Lockout padlocks', 'Lockout hasps', 'Danger tags', 'Two-pole voltage tester', 'Proving unit']) expect(names).toContain(want);
  });

  it('gives recheck intervals only where they are a real practice, within 1 to 24 months', () => {
    for (const t of tools.filter((x) => x.recheckMonths)) expect(t.recheckMonths, t.name).toBeGreaterThanOrEqual(1);
    for (const t of tools.filter((x) => x.recheckMonths)) expect(t.recheckMonths, t.name).toBeLessThanOrEqual(24);
    expect(tools.find((t) => t.name.startsWith('Cordless impact'))?.recheckMonths).toBeUndefined();
    expect(cribNote({ name: 'x', recheckMonths: 12 })).toMatch(/every 12 months/);
    expect(cribNote({ name: 'x' })).not.toMatch(/months/);
  });

  it('numbers new tools after the highest one already in the crib', () => {
    expect(nextToolNumbers([], 3)).toEqual(['TC-001', 'TC-002', 'TC-003']);
    expect(nextToolNumbers(['TC-007', 'tc-012', 'FLUKE-1', null, 'TC-3x'], 2)).toEqual(['TC-013', 'TC-014']);
    expect(nextToolNumbers(['T.1', 'T.9'], 1, 'T.')).toEqual(['T.010']);
    expect(nextToolNumbers(['TC-1234'], 1)).toEqual(['TC-1235']);
  });

  it('adds records the tool crib accepts', () => {
    const mod = getModule('tool-crib')!;
    for (const t of tools) {
      const parsed = parseRecord(mod, { title: t.name, status: 'Available', tool_number: 'TC-001', notes: cribNote(t) }, 'create');
      expect(parsed.ok, t.name).toBe(true);
    }
  });

  it('starts closed, with one button to open the list', () => {
    const html = renderToStaticMarkup(createElement(ToolCribStocker, { onDone: () => {} }));
    expect(html).toContain('data-testid="crib-stocker"');
    expect(html).toContain(`${CRIB_TOOL_COUNT} tools`);
    expect(html).toContain('Choose tools');
  });
});
