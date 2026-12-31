// Sequence, scoring and attribution for cold outreach. Pure functions: the sender in lib/outreach.ts
// decides what may go out; this file only ranks leads, picks copy and says when a follow-up is due.
import { createHash } from 'node:crypto';
import { normalizeProvinceCode } from './provinces';
import { buildUtmUrl } from './utm';

export type OutreachStep = 1 | 2 | 3;
export type OutreachTrade = 'electrical' | 'plumbing' | 'hvac' | 'carpenter' | 'general';

export const STEP_TEMPLATES: Record<OutreachStep, string> = {
  1: 'step-1-intro',
  2: 'step-2-followup',
  3: 'step-3-breakup',
};

/** Days after the previous step before the next one is due, and the oldest a follow-up may be. */
export const STEP_GAP_DAYS: Record<2 | 3, number> = { 2: 4, 3: 7 };
export const FOLLOWUP_MAX_AGE_DAYS = 45;

/** Highest step the sender may use. Anything unparsable falls back to step 1 only: fail closed. */
export function maxStep(env: Record<string, string | undefined> = process.env): OutreachStep {
  const raw = (env.OUTREACH_MAX_STEP || '').trim();
  if (!raw) return 3;
  const n = Number(raw);
  return n === 2 || n === 3 ? n : 1;
}

/** The four core trades, however the lead list spelled them. Anything else gets the general copy. */
export function tradeOf(value?: string | null): OutreachTrade {
  const t = (value || '').toLowerCase();
  if (/electric/.test(t)) return 'electrical';
  if (/plumb/.test(t)) return 'plumbing';
  if (/hvac|heating|cooling|furnace|refrigeration|mechanical/.test(t)) return 'hvac';
  if (/carpent|framing|general contract|renovat/.test(t)) return 'carpenter';
  return 'general';
}

/** Step-1 copy is trade-specific; follow-ups are shared so the thread reads as one conversation. */
export function templateFor(step: OutreachStep, trade: OutreachTrade): string {
  return step === 1 && trade !== 'general' ? `step-1-${trade}` : STEP_TEMPLATES[step];
}

export const ALL_TEMPLATES = [
  'step-1-intro',
  'step-1-electrical',
  'step-1-plumbing',
  'step-1-hvac',
  'step-1-carpenter',
  'step-2-followup',
  'step-3-breakup',
] as const;

/**
 * Stable A/B subject split per lead and step. Hashed, so a lead's subject at one step says nothing about the next:
 * otherwise step 2's test would also be measuring step 1's subject.
 */
export function variantFor(email: string, step: OutreachStep): 'a' | 'b' {
  return createHash('sha256').update(`${email.trim().toLowerCase()}|${step}|split`).digest()[0] % 2 === 0 ? 'a' : 'b';
}

/** Calculator landing page per trade: steps 1 and 2 pitch the quote calculator, so the link opens the trade's own. */
const CTA_PATHS: Record<OutreachTrade, string> = {
  electrical: '/free-calculators/200a-service-upgrade',
  plumbing: '/free-calculators/water-heater-replacement',
  hvac: '/free-calculators/furnace-replacement',
  carpenter: '/free-calculators/basement-finishing',
  general: '/free-calculators',
};
/** What the follow-up calls the job its trade's page prices. */
export const TRADE_JOBS: Record<OutreachTrade, string> = {
  electrical: 'a 200 A service upgrade',
  plumbing: 'a water heater swap',
  hvac: 'a furnace replacement',
  carpenter: 'a basement finishing job',
  general: 'a common job',
};
/** Step 3 pitches the holdback calculator instead, whatever the trade. */
const HOLDBACK_PATH = '/free-calculators/holdback';

/** The utm_campaign a step's CTA carries. supabase/queries/utm_campaign_scoreboard.sql rebuilds the same name in SQL. */
export function campaignFor(step: OutreachStep, trade: OutreachTrade): string {
  return `step${step}-${trade}`;
}

/** The utm_content a subject variant's CTA carries. */
export function variantTag(variant: 'a' | 'b'): string {
  return `subject-${variant}`;
}

/** `province` is the lead's own. Without it the calculators open on Saskatchewan's labour rate and tax. */
export function ctaUrl(siteUrl: string, step: OutreachStep, trade: OutreachTrade, variant: 'a' | 'b', province?: string | null): string {
  const base = siteUrl.replace(/\/$/, '');
  const code = normalizeProvinceCode(province);
  return buildUtmUrl(`${base}${step === 3 ? HOLDBACK_PATH : CTA_PATHS[trade]}${code ? `?province=${code}` : ''}`, {
    utm_source: 'outreach',
    utm_medium: 'email',
    utm_campaign: campaignFor(step, trade),
    utm_content: variantTag(variant),
  });
}

/**
 * The campaign a logged send's CTA carried, from its send-log template and the lead's trade. Step-1 copy is
 * per trade, so its template names the trade; follow-ups share copy, so their trade comes from the lead.
 */
export function campaignOfSend(template: string, leadTrade?: string | null): string {
  const step = stepOfTemplate(template);
  if (step === 1) {
    const named = /^step-1-(electrical|plumbing|hvac|carpenter)$/.exec(template)?.[1] as OutreachTrade | undefined;
    return campaignFor(1, named ?? 'general');
  }
  return campaignFor(step, tradeOf(leadTrade));
}

export interface ScorableLead {
  consent_basis?: string | null;
  consent_found_on?: string | null;
  trade?: string | null;
  province?: string | null;
  company_name?: string | null;
  contact_name?: string | null;
  personalized_line?: string | null;
  email?: string | null;
}

/**
 * Who gets emailed first when the cap is smaller than the queue: strongest consent, core trade,
 * a named person over a generic inbox, fresher proof over stale. Every province ranks the same;
 * which provinces may be emailed at all is decided by the send hours (outreach/warmup-schedule.json).
 */
export function leadScore(lead: ScorableLead, now: Date): number {
  let score = 0;
  score += { express_consent: 40, existing_business_relationship: 30, disclosed_business_address: 20, published_business_address: 10 }[lead.consent_basis ?? ''] ?? 0;
  const trade = tradeOf(lead.trade);
  score += trade === 'electrical' ? 25 : trade === 'general' ? 0 : 18;
  if (lead.personalized_line?.trim()) score += 12;
  if (lead.contact_name?.trim()) score += 8;
  if (lead.company_name?.trim()) score += 5;
  const local = (lead.email || '').split('@')[0].toLowerCase();
  if (['info', 'office', 'admin', 'contact', 'sales', 'hello'].includes(local)) score -= 6;
  const found = Date.parse(lead.consent_found_on || '');
  if (Number.isFinite(found)) {
    const ageDays = (now.getTime() - found) / 86_400_000;
    score += ageDays <= 30 ? 10 : ageDays <= 90 ? 6 : ageDays <= 180 ? 3 : 0;
  }
  return score;
}

/** Which step is due next, from the send log. Null when the sequence is finished, too soon, or too stale. */
export function nextStep(sentSteps: { step: OutreachStep; at: Date }[], now: Date, cap: OutreachStep): OutreachStep | null {
  const done = new Map(sentSteps.map((s) => [s.step, s.at]));
  if (!done.has(1)) return 1;
  for (const step of [2, 3] as const) {
    if (step > cap || done.has(step)) continue;
    const previous = done.get((step - 1) as OutreachStep);
    if (!previous) return null;
    const ageDays = (now.getTime() - previous.getTime()) / 86_400_000;
    if (ageDays > FOLLOWUP_MAX_AGE_DAYS) return null;
    return ageDays >= STEP_GAP_DAYS[step] ? step : null;
  }
  return null;
}

/** Template name in the send log back to its step. Unknown names count as step 1, the conservative read. */
export function stepOfTemplate(template: string): OutreachStep {
  if (template.startsWith('step-3')) return 3;
  if (template.startsWith('step-2')) return 2;
  return 1;
}
