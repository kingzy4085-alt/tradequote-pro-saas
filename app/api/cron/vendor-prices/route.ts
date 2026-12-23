import { NextResponse } from 'next/server';
import { jsonError, readJson } from '@/lib/api';
import { isDryRun, requireCron } from '@/lib/cron';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { supplierForVendor } from '@/lib/suppliers';
import { VENDOR_PRICE_MAX, checkVendorPrices, isBaselineVendor } from '@/lib/vendor-prices';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Supplier prices from the biweekly n8n sync: `{ dryRun, strict?, prices: [...] }`.
 * It is a dry run unless dryRun is exactly false. A dry run never opens the database.
 * A live run writes accepted prices in one upsert, and never lets an older observation
 * overwrite a fresher saved one: those rows are reported as skipped. With `strict: true`
 * any rejected or outlier row stops the whole live run, so nothing is half-applied.
 */
export async function POST(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;

  const body = (await readJson(request, 500_000).catch(() => null)) as { dryRun?: unknown; strict?: unknown; prices?: unknown } | null;
  if (!body || typeof body !== 'object' || Array.isArray(body) || !Array.isArray(body.prices)) return jsonError(400, 'Send a list of prices');
  const unknownKeys = Object.keys(body).filter((k) => !['dryRun', 'strict', 'prices'].includes(k));
  if (unknownKeys.length) return jsonError(400, `Unknown field: ${unknownKeys[0]}`);
  if (body.prices.length === 0 || body.prices.length > VENDOR_PRICE_MAX) return jsonError(400, `Send between 1 and ${VENDOR_PRICE_MAX} prices at a time`);

  const dryRun = isDryRun(request, body.dryRun);
  const strict = body.strict === true;
  const { accepted, rejected, outliers, warnings, duplicates } = checkVendorPrices(body.prices);
  if (outliers.length) console.warn('Vendor prices held back as outliers', JSON.stringify(outliers));
  const summary = { dryRun, strict, received: body.prices.length, accepted: accepted.length, rejected, outliers, warnings, duplicates };
  if (dryRun) return NextResponse.json({ ok: true, ...summary, written: 0, skipped: [] });

  // Our own reference figures are for dry runs only, however the vendor name is capitalised,
  // and a batch mixing them with real prices writes nothing at all.
  if (accepted.some((p) => isBaselineVendor(p.vendor))) return jsonError(400, 'Reference baseline prices are for dry runs only');
  if (strict && (rejected.length || outliers.length))
    return NextResponse.json({ ok: false, ...summary, written: 0, skipped: [], error: 'Strict run stopped: some prices were rejected or held back, so nothing was written.' }, { status: 422 });

  const admin = createSupabaseAdminClient();
  const skipped: { itemCode: string; regionCode: string; vendor: string; reason: string }[] = [];
  let toWrite = accepted;
  if (accepted.length) {
    // Fail closed: if the saved prices cannot be read, nothing is written, because an older
    // observation must never overwrite a fresher one.
    const { data: existing, error: readError } = await admin
      .from('regional_vendor_prices')
      .select('item_code, region_code, vendor, observed_at')
      .in('item_code', [...new Set(accepted.map((p) => p.itemCode))])
      .in('region_code', [...new Set(accepted.map((p) => p.regionCode))])
      .limit(5000);
    if (readError || !existing) {
      console.error('Vendor prices could not be checked against the saved prices', readError);
      return jsonError(500, 'The prices could not be saved');
    }
    const vendorKey = (vendor: string) => supplierForVendor(vendor)?.id ?? vendor.toLowerCase().replace(/[^a-z0-9]/g, '');
    const savedAt = new Map(
      (existing as { item_code: string; region_code: string; vendor: string; observed_at: string }[]).map((r) => [
        JSON.stringify([r.item_code, r.region_code, vendorKey(r.vendor)]),
        Date.parse(r.observed_at),
      ])
    );
    toWrite = accepted.filter((p) => {
      const key = JSON.stringify([p.itemCode, p.regionCode, vendorKey(p.vendor)]);
      const saved = savedAt.get(key);
      if (saved !== undefined && Number.isFinite(saved) && Date.parse(p.observedAt) <= saved) {
        skipped.push({ itemCode: p.itemCode, regionCode: p.regionCode, vendor: p.vendor, reason: 'A price seen at the same time or later is already saved; this one was not written over it.' });
        return false;
      }
      return true;
    });
  }

  if (toWrite.length) {
    const now = new Date().toISOString();
    const rows = toWrite.map((p) => ({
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
  return NextResponse.json({ ok: !logError, ...summary, written: toWrite.length, skipped }, { status: logError ? 500 : 200 });
}
