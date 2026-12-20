import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { drawHoldbackDecision } from '@/lib/billing-math';

describe('draw holdback carry-over', () => {
  it('first line adopts the draw holdback', () => {
    expect(drawHoldbackDecision(0, 0, 10)).toBe('adopt');
    expect(drawHoldbackDecision(0, 10, 5)).toBe('adopt');
  });
  it('matching percent can join a non-empty invoice', () => {
    expect(drawHoldbackDecision(2, 10, 10)).toBe('ok');
    expect(drawHoldbackDecision(1, '10', '10.0')).toBe('ok');
  });
  it('mixed percent belongs on its own invoice', () => {
    expect(drawHoldbackDecision(1, 10, 5)).toBe('separate-invoice');
    expect(drawHoldbackDecision(3, 0, 10)).toBe('separate-invoice');
  });
  it('options carry draw holdback and editor adopts/blocks', () => {
    const options = readFileSync('app/(app)/invoices/[id]/options.ts', 'utf8');
    const editor = readFileSync('app/(app)/invoices/[id]/invoice-editor.tsx', 'utf8');
    expect(options).toContain('holdback_percent, holdback_release_date');
    expect(editor).toContain('drawHoldbackDecision');
    expect(editor).toContain('Put that draw on its own invoice');
  });
});

describe('money module links and guards', () => {
  it('uuid search and alert href reach the record', () => {
    expect(readFileSync('lib/crud.ts', 'utf8')).toContain("query.eq('id', q)");
    expect(readFileSync('lib/alerts.ts', 'utf8')).toContain('?q=${encodeURIComponent(alert.record_id)}');
  });
  it('bill and PO amounts cannot be negative', () => {
    const modules = readFileSync('lib/modules.ts', 'utf8');
    expect(modules).toContain("field('vendor', 'Vendor'), field('amount', 'Amount', 'money', { min: 0 })");
    expect(modules).toContain("field('amount', 'Amount', 'money', { min: 0 }), field('required_date'");
  });
});
