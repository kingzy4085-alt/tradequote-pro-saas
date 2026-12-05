import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { LeadStage } from '@/lib/growth/engine';

export interface GrowthLedgerRecord {
  key: string;
  eventType: string;
  email: string;
  stage: LeadStage;
  firstSeenAt: string;
  lastUpdatedAt: string;
  hits: number;
}

const STAGE_RANK: Record<LeadStage, number> = {
  captured: 1,
  qualified: 2,
  sequence_active: 3,
  replied: 4,
  trial_started: 5,
  converted: 6,
  unsubscribed: 99,
};

const ledger = new Map<string, GrowthLedgerRecord>();

export async function recordGrowthOutreachReviewEvent(
  supabase: SupabaseClient,
  input: {
    idempotencyKey: string;
    eventType: string;
    email: string;
    source: 'seo_calculator' | 'comparison_page' | 'outbound_list' | 'referral' | 'reply' | 'billing';
    sourceReference: string;
    stage: LeadStage;
    status: 'pending_review' | 'suppressed' | 'not_eligible';
    consent?: { recordedAt: string; source: string; evidence: string };
  }
): Promise<{ duplicate: boolean; id: string }> {
  const hash = (value: string) => createHash('sha256').update(value).digest('hex');
  const { data, error } = await supabase
    .from('growth_outreach_events')
    .insert({
      idempotency_key: hash(input.idempotencyKey),
      event_type: input.eventType,
      email_sha256: hash(input.email.trim().toLowerCase()),
      source: input.source,
      source_reference: input.sourceReference,
      consent_recorded_at: input.consent?.recordedAt ?? null,
      consent_source: input.consent?.source ?? null,
      consent_evidence_sha256: input.consent ? hash(input.consent.evidence) : null,
      stage: input.stage,
      status: input.status,
    })
    .select('id')
    .single();

  if (!error && typeof data?.id === 'string') return { duplicate: false, id: data.id };
  if (error?.code !== '23505') throw error ?? new Error('Could not record outreach review event.');

  const { data: existing, error: readError } = await supabase
    .from('growth_outreach_events')
    .select('id')
    .eq('idempotency_key', hash(input.idempotencyKey))
    .maybeSingle();
  if (readError) throw readError;
  if (typeof existing?.id !== 'string') throw new Error('Could not find the existing outreach review event.');
  return { duplicate: true, id: existing.id };
}

export function resolveNextLeadStage(current: LeadStage | undefined, candidate: LeadStage): LeadStage {
  if (!current) return candidate;
  if (current === 'unsubscribed' || candidate === 'unsubscribed') return 'unsubscribed';
  const curRank = STAGE_RANK[current] ?? 1;
  const nextRank = STAGE_RANK[candidate] ?? 1;
  return nextRank >= curRank ? candidate : current;
}

export function recordIdempotentGrowthEvent(params: {
  key: string;
  eventType: string;
  email: string;
  stage: LeadStage;
}): { duplicate: boolean; record: GrowthLedgerRecord } {
  const cleanKey = params.key.trim().toLowerCase();
  const cleanEmail = params.email.trim().toLowerCase();
  const now = new Date().toISOString();
  const existing = ledger.get(cleanKey);

  if (existing) {
    existing.hits += 1;
    existing.lastUpdatedAt = now;
    existing.stage = resolveNextLeadStage(existing.stage, params.stage);
    ledger.set(cleanKey, existing);
    return { duplicate: true, record: existing };
  }

  const created: GrowthLedgerRecord = {
    key: cleanKey,
    eventType: params.eventType,
    email: cleanEmail,
    stage: params.stage,
    firstSeenAt: now,
    lastUpdatedAt: now,
    hits: 1,
  };
  ledger.set(cleanKey, created);
  return { duplicate: false, record: created };
}

export interface GrowthLedgerAdapter {
  save(record: GrowthLedgerRecord): Promise<void> | void;
}

let activeAdapter: GrowthLedgerAdapter | null = null;

export function setGrowthLedgerAdapter(adapter: GrowthLedgerAdapter | null): void {
  activeAdapter = adapter;
}

export async function recordIdempotentGrowthEventDurable(params: {
  key: string;
  eventType: string;
  email: string;
  stage: LeadStage;
}): Promise<{ duplicate: boolean; record: GrowthLedgerRecord }> {
  const res = recordIdempotentGrowthEvent(params);
  if (activeAdapter) {
    await activeAdapter.save(res.record);
  }
  return res;
}
