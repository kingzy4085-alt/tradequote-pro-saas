import type { SupabaseClient } from '@supabase/supabase-js';
import type { CompanyPrice } from '@/lib/costbook';
import { PRICE_BOOK_COLUMNS, PRICE_BOOK_LIST_LIMIT, sanitizeCompanyPrices } from '@/lib/price-book';

/**
 * The company's own saved prices and labour hours (material_price_book), read as the signed-in user
 * so row level security decides what is visible. Uses the same columns and row shape as the price
 * book page, so an AI draft or assistant answer prices a line the way the company set it up.
 * Any failure means "no company prices": pricing falls back to the reference catalog rather than
 * failing the request. A row with no usable price is skipped, never priced at zero by accident.
 */
export async function loadCompanyPrices(supabase: SupabaseClient, companyId: string): Promise<CompanyPrice[]> {
  try {
    const { data, error } = await supabase
      .from('material_price_book')
      .select(PRICE_BOOK_COLUMNS)
      .eq('company_id', companyId)
      .limit(PRICE_BOOK_LIST_LIMIT);
    if (error || !Array.isArray(data)) {
      if (error) console.error('Company price book could not be read', error);
      return [];
    }
    return sanitizeCompanyPrices(data as Record<string, unknown>[]);
  } catch (err) {
    console.error('Company price book could not be read', err);
    return [];
  }
}
