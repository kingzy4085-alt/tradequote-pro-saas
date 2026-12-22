// Every public calculator page offers the province and city picker from the start, even the ones that
// price nothing until the contractor enters a code-book figure (box fill, conductor size).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ToolWorkbench from '@/app/tools/[id]/tool-workbench';
import { CALCULATORS } from '@/lib/calc/registry';

describe('the calculator page region picker', () => {
  it('shows on all 40 calculators, with Saskatchewan and Alberta and their cities', () => {
    expect(CALCULATORS).toHaveLength(40);
    for (const c of CALCULATORS) {
      const html = renderToStaticMarkup(createElement(ToolWorkbench, { calcId: c.id }));
      expect(html, c.id).toContain('id="tool-region"');
      for (const code of ['SK', 'AB', 'SK-REGINA', 'SK-SASKATOON', 'AB-CALGARY', 'AB-EDMONTON']) expect(html, `${c.id} ${code}`).toContain(`<option value="${code}"`);
    }
  });

  it('says what to fill in when there is nothing to price yet', () => {
    for (const id of ['box-fill', 'conductor-size']) {
      const html = renderToStaticMarkup(createElement(ToolWorkbench, { calcId: id }));
      expect(html, id).toContain('Fill in your job above to price it for');
      expect(html, id).not.toContain('<table');
    }
  });
});
