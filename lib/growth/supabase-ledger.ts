import { createSupabaseAdminClient } from '@/lib/supabase/server';
import {
  setGrowthLedgerAdapter,
  type GrowthLedgerAdapter,
  type GrowthLedgerRecord,
} from '@/lib/growth/ledger';

export const GROWTH_LEDGER_TABLE = 'growth_ledger';

export function createSupabaseGrowthLedgerAdapter(
  tableName = GROWTH_LEDGER_TABLE
): GrowthLedgerAdapter {
  return {
    async save(record: GrowthLedgerRecord): Promise<void> {
      const admin = createSupabaseAdminClient();
      const { error } = await admin.from(tableName).upsert(
        {
          ledger_key: record.key,
          event_type: record.eventType,
          email: record.email,
          stage: record.stage,
          first_seen_at: record.firstSeenAt,
          last_updated_at: record.lastUpdatedAt,
          hits: record.hits,
        },
        { onConflict: 'ledger_key' }
      );
      if (error) {
        throw new Error(`Failed to persist growth ledger record: ${error.message}`);
      }
    },
  };
}

export function installSupabaseGrowthLedger(tableName = GROWTH_LEDGER_TABLE): boolean {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return false;
  }
  setGrowthLedgerAdapter(createSupabaseGrowthLedgerAdapter(tableName));
  return true;
}
