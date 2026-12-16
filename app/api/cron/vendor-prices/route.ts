import { NextResponse } from 'next/server';
import { jsonError, readJson } from '@/lib/api';
import { isDryRun, requireCron } from '@/lib/cron';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { BASELINE_VENDOR, VENDOR_PRICE_MAX, checkVendorPrices } from '@/lib/vendor-prices';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Supplier prices from the biweekly n8n sync: `{ dryRun, prices: [...] }`.
 * It is a dry run unless dryRun is exactly false. A dry run never opens the database.
 */
export async function POST(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;

  const body = (await readJson(request, 500_000).catch(() => null)) as { dryRun?: unknown; prices?: unknown } | null;
  if (!body || !Array.isArray(body.prices)) return jsonError(400, 'Send a list of prices');
  if (body.prices.length === 0 || body.prices.length > VENDOR_PRICE_MAX) return jsonError(400, `Send between 1 and ${VENDOR_PRICE_MAX} prices at a time`);

  const dryRun = isDryRun(request, body.dryRun);
  const { accepted, rejected, outliers } = checkVendorPrices(body.prices);
  if (outliers.length) console.warn('Vendor prices held back as outliers', JSON.stringify(outliers));
  const summary = { dryRun, received: body.prices.length, accepted: accepted.length, rejected, outliers };
  if (dryRun) return NextResponse.json({ ok: true, ...summary, written: 0 });

  if (accepted.some((p) => p.vendor === BASELINE_VENDOR)) return jsonError(400, 'Reference baseline prices are for dry runs only');

  const admin = createSupabaseAdminClient();
  if (accepted.length) {
    const now = new Date().toISOString();
    const rows = accepted.map((p) => ({
      item_code: p.itemCode,
      region_code: p.regionCode,
      vendor: p.vendor,
      unit_cost: p.unitCost,
      unit: p.unit,
      source_url: p.sourceUrl ?? null,
      observed_at: p.observedAt,
      updated_at: now,
    }));
    const { error } = await admin.from('regional_vendor_prices').upsert(rows, { onConflict: 'item_code,region_code,vendor' });
    if (error) {
      console.error('Vendor prices could not be saved', error);
      return jsonError(500, 'The prices could not be saved');
    }
  }
  const { error: logError } = await admin.from('regional_vendor_price_runs').insert({ received: summary.received, accepted: accepted.length, rejected, outliers });
  if (logError) console.error('Vendor price run could not be logged', logError);
  return NextResponse.json({ ok: !logError, ...summary, written: accepted.length }, { status: logError ? 500 : 200 });
}
