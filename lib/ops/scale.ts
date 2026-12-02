export interface IdempotentFieldSubmission<T> {
  idempotencyKey: string;
  tenantId: string;
  module: 'timecards' | 'daily_logs' | 'loto' | 'change_orders';
  createdAtIso: string;
  payload: T;
}

export interface CostbookQuoteSnapshot {
  version: string;
  capturedAtIso: string;
  tradeMultipliers: Record<string, number>;
  overtimeMultiplier: number;
  notes: string;
}

export function buildFieldIdempotencyKey(
  tenantId: string,
  module: IdempotentFieldSubmission<unknown>['module'],
  seed: string
): string {
  const cleanSeed = seed.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  return `${tenantId}:${module}:${cleanSeed}`;
}

export function deduplicateFieldQueue<T>(
  items: ReadonlyArray<IdempotentFieldSubmission<T>>
): IdempotentFieldSubmission<T>[] {
  const seen = new Set<string>();
  const unique: IdempotentFieldSubmission<T>[] = [];
  for (const item of items) {
    if (!seen.has(item.idempotencyKey)) {
      seen.add(item.idempotencyKey);
      unique.push(item);
    }
  }
  return unique;
}

export function createCostbookSnapshot(
  tradeMultipliers: Record<string, number>,
  overtimeMultiplier: number,
  notes = 'Locked quote costbook snapshot'
): CostbookQuoteSnapshot {
  return {
    version: `cb-${new Date().toISOString().slice(0, 10)}`,
    capturedAtIso: new Date().toISOString(),
    tradeMultipliers: { ...tradeMultipliers },
    overtimeMultiplier,
    notes,
  };
}

export function isCleanSlateAccount(recordCounts: Record<string, number>): boolean {
  return Object.values(recordCounts).every((count) => count === 0);
}
