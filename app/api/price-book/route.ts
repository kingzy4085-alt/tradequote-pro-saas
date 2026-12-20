import { NextResponse } from 'next/server';
import { dbError, jsonError, readJson, requireApi } from '@/lib/api';
import { getItem, referenceCost } from '@/lib/costbook';
import { getModule } from '@/lib/modules';
import { PRICE_BOOK_COLUMNS, PRICE_BOOK_LIST_LIMIT, parsePriceBookBody, priceBookWarnings, sanitizeCompanyPrices } from '@/lib/price-book';

export const dynamic = 'force-dynamic';

// A company's own prices feed estimates, so whoever may read or write estimates may read or write these
const estimates = getModule('estimates')!;

type SavedRow = { item_code: string; unit_cost: number; labour_hours: number | null; description: string | null; unit: string | null; category: string | null };

export async function GET() {
  const ctx = await requireApi({ minRank: estimates.read });
  if (ctx instanceof Response) return ctx;
  const { data, error } = await ctx.supabase.from('material_price_book').select(PRICE_BOOK_COLUMNS).eq('company_id', ctx.company.id).order('item_code').limit(PRICE_BOOK_LIST_LIMIT);
  if (error) return dbError(error, 'loading your price book');
  // A saved row with no usable price is left out rather than shown as $0 or NaN
  const prices = sanitizeCompanyPrices((data ?? []) as unknown as SavedRow[]).sort((a, b) => a.itemCode.localeCompare(b.itemCode));
  return NextResponse.json({ data: prices });
}

export async function PUT(request: Request) {
  const ctx = await requireApi({ minRank: estimates.write, write: true });
  if (ctx instanceof Response) return ctx;

  let body: unknown;
  try {
    body = await readJson(request);
  } catch (err) {
    return jsonError(err instanceof RangeError ? 413 : 400, err instanceof RangeError ? 'Request too large' : 'Invalid JSON');
  }
  const parsed = parsePriceBookBody(body);
  if (!parsed.ok) return jsonError(400, parsed.error);

  // A catalog price is per the catalog unit. Saving it per box would price every metre at a box
  // price in a takeoff, so a mismatched unit is refused instead of quietly re-interpreted.
  for (const p of parsed.items) {
    const item = getItem(p.itemCode);
    if (item && p.unit && p.unit !== item.unit) return jsonError(400, `${p.itemCode} is priced per ${item.unit}, not per ${p.unit}. Send the price per ${item.unit}.`);
  }

  // A price sent without a description or unit keeps what the company already had, then the catalog's wording.
  // Sending an empty description or unit clears it back to the catalog wording.
  const { data: existing, error: readError } = await ctx.supabase.from('material_price_book').select(PRICE_BOOK_COLUMNS).eq('company_id', ctx.company.id).limit(PRICE_BOOK_LIST_LIMIT);
  if (readError) return dbError(readError, 'saving your prices');
  const savedRows = (existing ?? []) as unknown as SavedRow[];
  const saved = new Map(savedRows.map((r) => [r.item_code.toUpperCase(), r]));

  const newCodes = parsed.items.filter((p) => !saved.has(p.itemCode)).length;
  if (saved.size + newCodes > PRICE_BOOK_LIST_LIMIT)
    return jsonError(400, `Your price book holds up to ${PRICE_BOOK_LIST_LIMIT} prices. Remove some before adding more.`);

  const rows = parsed.items.map((p) => {
    const was = saved.get(p.itemCode);
    const item = getItem(p.itemCode);
    return {
      item_code: p.itemCode,
      category: was?.category || item?.category || '',
      description: p.description === undefined ? was?.description || item?.description || p.itemCode : p.description || item?.description || p.itemCode,
      unit: p.unit === undefined ? was?.unit || item?.unit || 'ea' : p.unit || item?.unit || 'ea',
      unit_cost: p.unitCost,
      // company_id comes from a database default tied to the session, never from the client
      labour_hours: p.labourHours === undefined ? (was?.labour_hours ?? null) : p.labourHours,
    };
  });
  const { error } = await ctx.supabase.from('material_price_book').upsert(rows, { onConflict: 'company_id,item_code' });
  if (error) return dbError(error, 'saving your prices');

  const warnings = priceBookWarnings(parsed.items, (code) => referenceCost(code, ctx.company.province));
  // Codes are stored upper-case now; a legacy row for the same code in another case would shadow
  // the price just saved, so it is removed. A failure here is reported, not hidden.
  for (const p of parsed.items) {
    for (const row of savedRows) {
      if (row.item_code === p.itemCode || row.item_code.toUpperCase() !== p.itemCode) continue;
      const { error: cleanupError } = await ctx.supabase.from('material_price_book').delete().eq('company_id', ctx.company.id).eq('item_code', row.item_code);
      if (cleanupError) warnings.push({ itemCode: p.itemCode, message: `An older copy of ${p.itemCode} could not be removed. Delete it from the price book.` });
    }
  }
  return NextResponse.json({ data: { saved: rows.length, duplicates: parsed.duplicates, warnings } });
}

export async function DELETE(request: Request) {
  const ctx = await requireApi({ minRank: estimates.write, write: true });
  if (ctx instanceof Response) return ctx;
  const code = new URL(request.url).searchParams.get('code')?.trim();
  if (!code || code.length > 60) return jsonError(400, 'Say which item code to remove');
  // Codes are stored upper-case, but a legacy row may not be: find the row that is actually there,
  // and say so when there is none instead of reporting a deletion that never happened.
  let found: string | null = null;
  for (const candidate of [...new Set([code, code.toUpperCase()])]) {
    const { data, error } = await ctx.supabase.from('material_price_book').select('item_code').eq('company_id', ctx.company.id).eq('item_code', candidate).limit(1);
    if (error) return dbError(error, 'removing the price');
    if (data?.length) {
      found = candidate;
      break;
    }
  }
  if (!found) return jsonError(404, `No saved price for ${code.toUpperCase()}`);
  const { error } = await ctx.supabase.from('material_price_book').delete().eq('company_id', ctx.company.id).eq('item_code', found);
  if (error) return dbError(error, 'removing the price');
  return NextResponse.json({ data: { deleted: found } });
}
