import {
  calculateJobCostSnapshot,
  type JobCostInput,
  type JobCostSnapshot,
} from '@/lib/jobcosting/engine';
import {
  buildFieldIdempotencyKey,
  createCostbookSnapshot,
  deduplicateFieldQueue,
  type CostbookQuoteSnapshot,
  type IdempotentFieldSubmission,
} from '@/lib/ops/scale';
import { TRADE_MULTIPLIERS } from '@/lib/costbook/trades';

export interface StoredFieldEntry<TPayload = Record<string, unknown>> {
  idempotencyKey: string;
  tenantId: string;
  module: IdempotentFieldSubmission<TPayload>['module'];
  createdAtIso: string;
  payload: TPayload;
  duplicateDropped?: boolean;
}

export interface JobCostEvaluationResult {
  snapshot: JobCostSnapshot;
  costbookSnapshot: CostbookQuoteSnapshot;
  evaluatedAtIso: string;
}

// In-memory store fallback keyed by tenant/idempotencyKey when no external DB client is injected
const fieldSubmissionStore = new Map<string, StoredFieldEntry>();

export function evaluateAndPersistJobCost(
  input: JobCostInput,
  options?: {
    defaultMarkupPct?: number;
    tradeMultipliers?: Record<string, number>;
    overtimeMultiplier?: number;
    notes?: string;
  }
): JobCostEvaluationResult {
  const snapshot = calculateJobCostSnapshot(input, options?.defaultMarkupPct ?? 28);
  const costbookSnapshot = createCostbookSnapshot(
    options?.tradeMultipliers ?? TRADE_MULTIPLIERS,
    options?.overtimeMultiplier ?? input.overtimeMultiplier,
    options?.notes ?? 'Live API job-costing evaluation snapshot'
  );

  return {
    snapshot,
    costbookSnapshot,
    evaluatedAtIso: new Date().toISOString(),
  };
}

export function persistIdempotentFieldEntry<TPayload extends Record<string, unknown>>(params: {
  tenantId: string;
  module: IdempotentFieldSubmission<TPayload>['module'];
  seed: string;
  payload: TPayload;
  existingQueue?: ReadonlyArray<IdempotentFieldSubmission<TPayload>>;
}): {
  record: StoredFieldEntry<TPayload>;
  deduplicatedCount: number;
  alreadyExisted: boolean;
} {
  const idempotencyKey = buildFieldIdempotencyKey(
    params.tenantId,
    params.module,
    params.seed
  );

  const combinedQueue: IdempotentFieldSubmission<TPayload>[] = [
    ...(params.existingQueue ?? []),
    ...Array.from(fieldSubmissionStore.values())
      .filter((entry) => entry.tenantId === params.tenantId)
      .map((entry) => ({
        idempotencyKey: entry.idempotencyKey,
        tenantId: entry.tenantId,
        module: entry.module,
        createdAtIso: entry.createdAtIso,
        payload: entry.payload as TPayload,
      })),
    {
      idempotencyKey,
      tenantId: params.tenantId,
      module: params.module,
      createdAtIso: new Date().toISOString(),
      payload: params.payload,
    },
  ];

  const deduped = deduplicateFieldQueue(combinedQueue);
  const alreadyExisted = fieldSubmissionStore.has(idempotencyKey);

  const record: StoredFieldEntry<TPayload> = {
    idempotencyKey,
    tenantId: params.tenantId,
    module: params.module,
    createdAtIso: fieldSubmissionStore.get(idempotencyKey)?.createdAtIso ?? new Date().toISOString(),
    payload: params.payload,
    duplicateDropped: alreadyExisted,
  };

  if (!alreadyExisted) {
    fieldSubmissionStore.set(idempotencyKey, record as StoredFieldEntry);
  }

  return {
    record,
    deduplicatedCount: deduped.length,
    alreadyExisted,
  };
}

export function listStoredFieldEntries(tenantId?: string): StoredFieldEntry[] {
  const all = Array.from(fieldSubmissionStore.values());
  return tenantId ? all.filter((item) => item.tenantId === tenantId) : all;
}
