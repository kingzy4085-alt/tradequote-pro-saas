import { describe, expect, it } from 'vitest';
import { lastCheckedLabel } from '@/lib/alerts';
import { formatDateTime } from '@/lib/format';
import { provinceTimeZone } from '@/lib/provinces';

// Regression: dashboard (server, UTC) showed "3:52 p.m." while the alerts
// panel (browser, local) showed "9:52 a.m." for the same check. Both must
// render the timestamp in the company's province time zone, via the same
// formatter, so the two surfaces can never disagree again.
describe('last checked label timezone', () => {
  const iso = '2026-12-21T15:52:00.000Z';

  const inZone = (province: string) =>
    new Date(iso).toLocaleString('en-CA', { timeZone: provinceTimeZone(province), year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  it('renders in the company province time zone, not UTC or the runtime zone', () => {
    for (const province of ['SK', 'AB', 'BC', 'ON']) {
      expect(lastCheckedLabel(iso, province)).toBe(`Last checked ${inZone(province)}`);
      expect(formatDateTime(iso, province)).toBe(inZone(province));
    }
  });

  it('differs from the plain UTC rendering for a Saskatchewan company', () => {
    const utc = new Date(iso).toLocaleString('en-CA', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    expect(lastCheckedLabel(iso, 'SK')).not.toBe(`Last checked ${utc}`);
  });

  it('keeps the not-checked copy when there is no timestamp', () => {
    expect(lastCheckedLabel(null, 'SK')).toContain('Not checked yet');
  });
});
