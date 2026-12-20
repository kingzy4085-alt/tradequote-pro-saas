import { NextResponse } from 'next/server';
import { dbError, jsonError, requireApi } from '@/lib/api';
import { REGIONS, getRegion, priceItem, searchCatalog } from '@/lib/costbook';
import { TRADES, type Trade } from '@/lib/costbook/types';
import { getModule } from '@/lib/modules';
import { PRICE_BOOK_COLUMNS, PRICE_BOOK_LIST_LIMIT, priceAge, referenceStaleWarning, sanitizeCompanyPrices } from '@/lib/price-book';

export const dynamic = 'force-dynamic';

const estimates = getModule('estimates')!;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

/**
 * Reference catalog items priced for a region, with the company's own price beside each.
 * Every reference price carries its source and the month it was checked, and the response says
 * when the region asked for was not the region priced. Reference prices are dated retail
 * baselines, never live supplier quotes.
 */
export async function GET(request: Request) {
  const ctx = await requireApi({ minRank: estimates.read });
  if (ctx instanceof Response) return ctx;

  const params = new URL(request.url).searchParams;
  const q = (params.get('q') ?? '').slice(0, 100);
  const trade = params.get('trade') || undefined;
  if (trade && !TRADES.includes(trade as Trade)) return jsonError(400, `Trade must be one of: ${TRADES.join(', ')}`);
  const limitParam = params.get('limit');
  const asked = limitParam === null ? DEFAULT_LIMIT : Number(limitParam);
  if (!Number.isFinite(asked) || asked < 1) return jsonError(400, 'Limit must be a number of 1 or more');
  const limit = Math.min(Math.floor(asked), MAX_LIMIT);

  // The company's province is the default pricing area. An unknown metro falls back to its
  // province and anything else to Ontario, and the response names that fallback instead of
  // presenting another place's prices as the place that was asked for.
  const requested = (params.get('region') || '').trim().toUpperCase();
  const region = getRegion(requested || ctx.company.province);
  const fallback = !requested
    ? 'company-province'
    : REGIONS.some((r) => r.code === requested)
      ? null
      : region.code === requested.slice(0, 2)
        ? 'province'
        : 'ontario';
  const fallbackNote =
    fallback === 'province'
      ? `${requested} is not a priced city, so these are ${region.name} province-wide reference prices.`
      : fallback === 'ontario'
        ? `${requested} is not a known pricing region, so these are Ontario reference prices.`
        : fallback === 'company-province'
          ? `Priced for your company's province, ${region.name}.`
          : null;

  const { data, error } = await ctx.supabase.from('material_price_book').select(PRICE_BOOK_COLUMNS).eq('company_id', ctx.company.id).limit(PRICE_BOOK_LIST_LIMIT);
  if (error) return dbError(error, 'loading your price book');
  const own = new Map(sanitizeCompanyPrices((data ?? []) as never[]).map((p) => [p.itemCode, p]));

  const now = new Date();
  const items = searchCatalog(q, { trade: trade as Trade | undefined, limit }).map((item) => {
    // Reference only: the company's price is returned beside it, not mixed in
    const ref = priceItem(item.code, { region: region.code })!;
    const mine = own.get(item.code) ?? null;
    const age = priceAge(item.asOf, now);
    return {
      code: item.code,
      trade: item.trade,
      category: item.category,
      description: item.description,
      unit: item.unit,
      pack: item.pack ?? null,
      labourClass: item.labourClass,
      confidence: item.confidence,
      source: item.source,
      asOf: item.asOf,
      referenceUnitCost: ref.materialUnitCost,
      referenceLabourHours: ref.labourHoursPerUnit,
      referenceNote: ref.note ?? null,
      provenance: {
        kind: 'reference' as const,
        source: item.source,
        asOf: item.asOf,
        ageDays: age.ageDays,
        ageLevel: age.level,
        ageLabel: age.label,
        staleWarning: referenceStaleWarning(item.asOf, now),
        regionCode: region.code,
        regionName: region.name,
        materialFactor: region.materialFactor,
        isLiveSupplierPrice: false,
      },
      company: mine ? { unitCost: mine.unitCost, labourHours: mine.labourHours ?? null, isZero: mine.unitCost === 0 } : null,
    };
  });
  return NextResponse.json({
    data: items,
    region: {
      code: region.code,
      name: region.name,
      province: region.province,
      materialFactor: region.materialFactor,
      requestedRegion: requested || null,
      fallback,
      fallbackNote,
    },
  });
}
