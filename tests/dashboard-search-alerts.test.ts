// Lane I depth: search relevance/coverage/role gates, dashboard money reconciliation edges,
// and attention ordering. Pure logic only — the database gates are covered by dashboard.test.ts.
import { describe, expect, it } from 'vitest';
import { attentionOrder, checkIsStale, lessPartPayments, summariseJobs } from '@/lib/dashboard';
import type { JobCost } from '@/lib/job-cost';
import { MODULES } from '@/lib/modules';
import { cleanQuery, queryTokens, rankRows, scoreRow, searchFilter, searchTargets, toHit } from '@/lib/search';

describe('search coverage and role gates', () => {
  it('searches every visible module for an owner, and never a hidden one', () => {
    const slugs = searchTargets('owner').map((t) => t.mod.slug);
    for (const mod of MODULES.filter((m) => !m.hidden)) expect(slugs, mod.slug).toContain(mod.slug);
    for (const mod of MODULES.filter((m) => m.hidden)) expect(slugs, mod.slug).not.toContain(mod.slug);
  });

  it('keeps finance and people records away from ranks that cannot read them', () => {
    const crew = searchTargets('electrician').map((t) => t.mod.slug);
    for (const slug of ['invoices', 'receivables', 'payables', 'employees', 'hiring', 'crm', 'estimates', 'proposals', 'job-costing', 'progress-billing', 'vendors', 'purchase-orders', 'sub-compliance', 'change-orders']) {
      expect(crew, slug).not.toContain(slug);
    }
    // Crew still finds the field registers they work in.
    for (const slug of ['projects', 'tasks', 'fleet', 'warehouse-inventory', 'equipment-rentals', 'crew-schedule', 'maintenance']) {
      expect(crew, slug).toContain(slug);
    }
    const pm = searchTargets('project_manager').map((t) => t.mod.slug);
    for (const slug of ['invoices', 'receivables', 'payables', 'employees', 'hiring']) expect(pm, slug).not.toContain(slug);
    expect(pm).toContain('job-costing');
    const foreman = searchTargets('foreman').map((t) => t.mod.slug);
    expect(foreman).toContain('vendors');
    expect(foreman).not.toContain('payables');
  });

  it('never matches on a restricted, hidden or money column', () => {
    for (const target of searchTargets('owner')) {
      for (const column of target.columns.slice(1)) {
        const field = target.mod.fields.find((f) => f.key === column)!;
        expect(field.restricted, `${target.mod.slug}.${column}`).not.toBe(true);
        expect(field.hidden, `${target.mod.slug}.${column}`).not.toBe(true);
        expect(['text', 'email', 'tel', 'select'], `${target.mod.slug}.${column}`).toContain(field.type);
      }
    }
    // Account numbers are identifiers, not search terms.
    expect(searchTargets('owner').find((t) => t.mod.slug === 'sub-compliance')!.columns).not.toContain('wcb_account_number');
    expect(searchTargets('owner').find((t) => t.mod.slug === 'employees')!.columns).not.toContain('hourly_cost');
    // But a server-assigned invoice number stays searchable.
    expect(searchTargets('owner').find((t) => t.mod.slug === 'invoices')!.columns).toContain('invoice_number');
  });
});

describe('search query handling', () => {
  it('single-spaces the query and splits it into words', () => {
    expect(cleanQuery('  Smith   panel  ')).toBe('Smith panel');
    expect(queryTokens('Smith smith PANEL')).toEqual(['smith', 'panel']);
  });

  it('requires every word, in any column and any order', () => {
    expect(searchFilter(['title', 'client_name'], 'smith panel')).toBe(
      'and(or(title.ilike.%smith%,client_name.ilike.%smith%),or(title.ilike.%panel%,client_name.ilike.%panel%))'
    );
    // One word keeps the plain filter.
    expect(searchFilter(['title'], 'smith')).toBe('title.ilike.%smith%');
    // Hostile text still cannot add a condition.
    const hostile = searchFilter(['title', 'client_name'], 'a,b c(d)');
    expect(hostile).not.toContain('a,b');
    expect(hostile.startsWith('and(or(')).toBe(true);
  });

  it('matches a phone number typed without punctuation', () => {
    const target = searchTargets('owner').find((t) => t.mod.slug === 'crm')!;
    expect(target.phoneColumns).toEqual(['phone']);
    expect(searchFilter(target.columns, '3065551234', target.phoneColumns)).toContain('phone.ilike.%3%0%6%5%5%5%1%2%3%4%');
    // A short number is not treated as a phone number.
    expect(searchFilter(target.columns, '1234', target.phoneColumns)).not.toContain('%1%2%3%4%');
  });
});

describe('search ranking', () => {
  const target = searchTargets('owner').find((t) => t.mod.slug === 'invoices')!;
  const row = (id: string, title: string, invoice_number: string, client_name = '') => ({ id, title, status: 'Sent', invoice_number, client_name, client_address: '' });

  it('puts an exact number or name ahead of newer near-misses', () => {
    const rows = [row('new', 'Invoice 10420 for Smith', '10420'), row('exact', 'Panel upgrade', '1042'), row('mid', '1042 panel', '9')];
    expect(rankRows(target, rows, '1042').map((r) => r.id)).toEqual(['exact', 'mid', 'new']);
    expect(scoreRow(target, row('a', 'Smith', '1'), 'smith')).toBeGreaterThan(scoreRow(target, row('b', 'Smithson Electric', '2'), 'smith'));
    // An exact client beats a passing mention in a title.
    expect(scoreRow(target, row('d', 'Panel', '4', 'Smith'), 'smith')).toBeGreaterThan(scoreRow(target, row('c', 'Panel for Smith', '3'), 'smith'));
  });

  it('keeps most-recent-first among equals', () => {
    const rows = [row('newer', 'Panel A', '1'), row('older', 'Panel B', '2')];
    expect(rankRows(target, rows, 'panel').map((r) => r.id)).toEqual(['newer', 'older']);
  });

  it('shows the column a word matched when the title only matched another word', () => {
    const hit = toHit(target, row('1', 'Panel upgrade', '1042', 'Smith Electric'), 'smith panel');
    expect(hit.detail).toBe('Smith Electric');
  });
});

describe('dashboard money reconciliation', () => {
  const figures = { outstanding: 1000, overdue: 600, overdue_count: 2, over_30: 400, over_60: 200, over_90: 0 };

  it('a payment covering the invoice in full clears its overdue count', () => {
    const open = [{ due_date: '2026-11-20', total: 600, invoice_payments: [{ amount: 600 }] }];
    const out = lessPartPayments(figures, open, '2026-12-19');
    expect(out.overdue).toBe(0);
    expect(out.overdue_count).toBe(1);
    expect(out.outstanding).toBe(400);
  });

  it('buckets never go below zero', () => {
    const open = [{ due_date: '2026-09-01', total: 5000, invoice_payments: [{ amount: 5000 }] }];
    const out = lessPartPayments(figures, open, '2026-12-19');
    expect(out).toEqual({ outstanding: 0, overdue: 0, overdue_count: 1, over_30: 0, over_60: 0, over_90: 0 });
  });

  it('an unreadable due date still comes off outstanding, and nothing else', () => {
    const open = [{ due_date: 'not-a-date', total: 100, invoice_payments: [{ amount: 100 }] }];
    const out = lessPartPayments(figures, open, '2026-12-19');
    expect(out.outstanding).toBe(900);
    expect(out.overdue).toBe(600);
    expect(out.overdue_count).toBe(2);
  });
});

describe('attention order and staleness', () => {
  const alert = (id: string, severity: 'critical' | 'warning' | 'info', due_on: string | null) => ({ id, severity, due_on });

  it('a critical item due today sits with the overdue ones, ahead of overdue information', () => {
    const order = attentionOrder([alert('late-info', 'info', '2026-11-01'), alert('today-critical', 'critical', '2026-11-04'), alert('soon-warning', 'warning', '2026-11-06')], '2026-11-04');
    expect(order.map((a) => a.id)).toEqual(['today-critical', 'late-info', 'soon-warning']);
  });

  it('an unreadable last-checked time is behind, never fresh', () => {
    expect(checkIsStale('not-a-time', new Date('2026-11-04T18:00:00Z'))).toBe(true);
    expect(checkIsStale(null, new Date('2026-11-04T18:00:00Z'))).toBe(false);
  });
});

describe('job summary robustness', () => {
  it('one unreadable figure does not poison the totals', () => {
    const job = (over: Partial<JobCost>) =>
      ({ project_id: 'p', project_title: 'A', project_status: 'Active', status: 'On Track', revised_contract: 0, billed_amount: 0, margin: 0, margin_pct: null, ...over }) as JobCost;
    const s = summariseJobs([
      job({ project_id: '1', revised_contract: '1000', billed_amount: '250', margin: '100', margin_pct: 10 }),
      job({ project_id: '2', project_title: 'B', revised_contract: 'garbage' as never, billed_amount: Number.NaN as never, margin: undefined as never, margin_pct: Number.NaN as never }),
    ]);
    expect(s.contract).toBe(1000);
    expect(s.billed).toBe(250);
    expect(s.remaining).toBe(750);
    expect(s.marginPct).toBe(10);
    expect(s.byMargin.map((j) => j.project_id)).toEqual(['1', '2']);
  });
});
