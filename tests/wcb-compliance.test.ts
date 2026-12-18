// The WCB reporting guide for each province and territory, and the WCB & Compliance page built on it.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ page: null as unknown }));
vi.mock('@/lib/context', async (original) => ({ ...(await original<typeof import('@/lib/context')>()), getPageContext: async () => mocks.page }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));

import CompliancePage from '@/app/(app)/compliance/page';
import { companyToday } from '@/lib/alerts';
import { addDays } from '@/lib/calendar';
import { PROVINCES } from '@/lib/provinces';
import { WCB_REPORTING, reportDueBy, wcbReporting } from '@/lib/wcb-reporting';

describe('WCB reporting guide', () => {
  it('covers every province and territory, with the board\'s own page as the source', () => {
    for (const p of PROVINCES) {
      const g = WCB_REPORTING[p.code];
      expect(g, p.code).toBeDefined();
      expect(g.source).toMatch(/^https:\/\//);
      expect(g.form.length).toBeGreaterThan(5);
    }
  });

  it('has the deadlines the boards publish', () => {
    expect([WCB_REPORTING.ON.days, WCB_REPORTING.ON.businessDays]).toEqual([3, true]);
    expect([WCB_REPORTING.MB.days, WCB_REPORTING.MB.businessDays]).toEqual([5, true]);
    expect(WCB_REPORTING.AB.deadline).toMatch(/72 hours/);
    expect(WCB_REPORTING.QC.days).toBe(0);
    expect(wcbReporting('xx').province).toBe('ON');
  });

  it('counts business days past weekends, and calendar days straight through', () => {
    // 2026-12-17 is a Thursday
    expect(reportDueBy('2026-12-17', { days: 3, businessDays: true })).toBe('2026-12-22');
    expect(reportDueBy('2026-12-17', { days: 3, businessDays: false })).toBe('2026-12-20');
    expect(reportDueBy('2026-12-17', { days: 0, businessDays: false })).toBeNull();
    expect(reportDueBy('not a date', { days: 3, businessDays: false })).toBeNull();
  });
});

describe('WCB & Compliance page', () => {
  const COMPANY = { id: '00000000-0000-4000-8000-000000000001', name: 'Alpha Electric', province: 'MB' };
  const today = companyToday('MB');
  const render = async (role: string, tables: Record<string, unknown[]>) => {
    mocks.page = { status: 'ok', ctx: { supabase: fakeSupabase(tables), role, canWrite: true, company: COMPANY, user: { id: 'u1' } } };
    return renderToStaticMarkup(await CompliancePage());
  };
  const tables = () => ({
    safety_logs: [
      { id: 'i1', title: 'Cut hand on cable tray', status: 'Open', incident_type: 'Medical Aid', incident_date: addDays(today, -10), created_at: `${addDays(today, -10)}T15:00:00Z` },
      { id: 'i2', title: 'Near miss at lift', status: 'Open', incident_type: 'Near Miss', incident_date: today, created_at: `${today}T15:00:00Z` },
    ],
    sub_compliance: [
      { id: 's1', title: 'Prairie Drywall', status: 'Compliant', wcb_clearance_expiry: addDays(today, 5), liability_expiry: addDays(today, 200) },
      { id: 's2', title: 'North Mech', status: 'Compliant', wcb_clearance_expiry: addDays(today, 200), liability_expiry: addDays(today, 200) },
    ],
    employees: [{ id: 'e1', title: 'Sam Lee', status: 'Active', ticket_expiry: addDays(today, -1) }],
  });

  it('shows the province\'s board, the late injury report and the expiring sub', async () => {
    const html = await render('owner', tables());
    expect(html).toContain('WCB of Manitoba');
    expect(html).toContain('Employer Incident Report');
    expect(html).toContain('Cut hand on cable tray');
    expect(html).not.toContain('Near miss at lift');
    expect(html).toContain('Was due');
    expect(html).toContain('Prairie Drywall');
    expect(html).not.toContain('North Mech');
    expect(html).toContain('Sam Lee');
    expect(html).toContain('does not file with the board');
  });

  it('hides worker tickets from a foreman, and the page from crew', async () => {
    const html = await render('foreman', tables());
    expect(html).not.toContain('Sam Lee');
    expect(html).toContain('Owners and admins only');
    await expect(render('electrician', tables())).rejects.toThrow('NOT_FOUND');
  });
});
