// The funnel scoreboard, as pure computation over counts and records that already exist.
// No third-party tracker, no fingerprint, no person in any output: counts, rates with their
// denominators, and medians. The route in app/api/cron/scoreboard feeds this; tests feed it
// fixtures. Definitions and honest limits live in docs/funnel-scoreboard.md.
import { scrubTag, TRADE_IDS } from './attribution';
import { SAMPLE_PREFIX } from './first-win';

/** The funnel that matters, in order, mapped to the growth_events type that proves each step. */
export const FUNNEL_STEPS = [
  { step: 'landing_viewed', label: 'Landing viewed', unit: 'tab session', source: 'browser event, once per tab' },
  { step: 'calculator_started', label: 'Free calculator started', unit: 'tab session + tool', source: 'browser event, first change' },
  { step: 'calculator_completed', label: 'Free calculator completed', unit: 'tab session + tool', source: 'browser event, changed answer left 10s' },
  { step: 'lead_captured', label: 'Email captured', unit: 'lead record', source: 'leads row (breakdown or founding form)' },
  { step: 'trial_started', label: 'Trial signup', unit: 'company', source: 'companies row created' },
  { step: 'first_quote_created', label: 'First estimate', unit: 'company', source: 'first non-sample estimates row' },
  { step: 'proposal_sent', label: 'Proposal sent', unit: 'proposal', source: 'first proposal_shares row for a proposal' },
  { step: 'proposal_signed', label: 'Proposal signed', unit: 'proposal', source: 'proposal_shares decision = accepted' },
  { step: 'subscription_started', label: 'Paid', unit: 'subscription', source: 'companies subscription_status became active (first seen by sweep)' },
] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number]['step'];

/** Counted and shown after the funnel, never mixed into its conversion rates. */
// The ad path's browser steps (trial button clicked, signup form started, signup accepted) are counted here too,
// outside the funnel's rates: they are what a browser reported, and trial_started stays the proof of a trial.
export const AUXILIARY_STEPS = ['demo_completed', 'trial_cta_click', 'signup_started', 'signup_submitted', 'change_order_signed', 'progress_invoice_created', 'payment_failed', 'subscription_cancelled'] as const;

export interface ScoreboardRow {
  day: string;
  type: string;
  trade?: string | null;
  province?: string | null;
  campaign?: string | null;
  total: number;
}

const TOP_SPLIT = 10;

/**
 * Split counts by one dimension. Keys are scrubbed again here (rows written before scrubbing
 * existed, or by hand, must not leak a person through the scoreboard), anything unusable
 * lands in `unknown`, and the long tail folds into `other` so one-off junk cannot grow the
 * response without bound. Totals always add back up to the step total.
 */
export function splitCounts(rows: ScoreboardRow[], key: 'trade' | 'province' | 'campaign'): Record<string, number> {
  const sums = new Map<string, number>();
  for (const r of rows) {
    const raw = r[key] ?? '';
    let bucket: string;
    if (key === 'trade') bucket = (TRADE_IDS as readonly string[]).includes(raw) ? raw : 'unknown';
    else if (key === 'province') bucket = /^[A-Z]{2}$/.test(raw) ? raw : 'unknown';
    else bucket = scrubTag(raw, 150) ?? 'unknown';
    sums.set(bucket, (sums.get(bucket) ?? 0) + r.total);
  }
  const ranked = [...sums.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const out: Record<string, number> = {};
  let other = 0;
  ranked.forEach(([bucket, total], i) => {
    if (i < TOP_SPLIT || bucket === 'unknown') out[bucket] = total;
    else other += total;
  });
  if (other) out.other = (out.other ?? 0) + other;
  return out;
}

export interface StepScore {
  step: string;
  label: string;
  unit: string;
  total: number;
  /** This step's period count divided by the previous step's period count. Null when the previous step is 0. */
  conversion_from_previous: number | null;
  /** Same, against landing_viewed. Null when there were no landing views. */
  conversion_from_landing: number | null;
  /**
   * True when this step out-counts the previous one in the window. That happens honestly
   * (a trial that started before the window signs a proposal inside it) and is flagged
   * instead of being capped at 100% and hidden.
   */
  exceeds_previous: boolean;
  by_trade: Record<string, number>;
  by_province: Record<string, number>;
  by_campaign: Record<string, number>;
}

const rate = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 10_000) / 10_000 : null);

/**
 * Period counts, not a cohort: the people in one step are not tracked into the next
 * (by design — there is no cross-step person id), so a rate here is "how many of step B
 * happened in the window for each step A in the window", useful for direction and for
 * spotting a broken step, not a true conversion probability. Activation below is the
 * cohort-true view for companies.
 */
export function buildScoreboard(rows: ScoreboardRow[]): {
  funnel: StepScore[];
  auxiliary: { step: string; total: number }[];
  daily: { day: string; totals: Record<string, number> }[];
} {
  const known = new Set<string>([...FUNNEL_STEPS.map((s) => s.step), ...AUXILIARY_STEPS]);
  const clean = rows.filter((r) => known.has(r.type) && Number.isFinite(r.total) && r.total > 0 && /^\d{4}-\d{2}-\d{2}$/.test(r.day));
  const totalOf = (step: string) => clean.filter((r) => r.type === step).reduce((n, r) => n + r.total, 0);
  const landing = totalOf('landing_viewed');
  let previous: number | null = null;
  const funnel = FUNNEL_STEPS.map(({ step, label, unit }) => {
    const list = clean.filter((r) => r.type === step);
    const total = list.reduce((n, r) => n + r.total, 0);
    const score: StepScore = {
      step,
      label,
      unit,
      total,
      conversion_from_previous: previous === null ? null : rate(total, previous),
      conversion_from_landing: step === 'landing_viewed' ? null : rate(total, landing),
      exceeds_previous: previous !== null && total > previous,
      by_trade: splitCounts(list, 'trade'),
      by_province: splitCounts(list, 'province'),
      by_campaign: splitCounts(list, 'campaign'),
    };
    previous = total;
    return score;
  });
  const auxiliary = AUXILIARY_STEPS.map((step) => ({ step, total: totalOf(step) }));
  const byDay = new Map<string, Record<string, number>>();
  for (const r of clean) {
    const totals = byDay.get(r.day) ?? {};
    totals[r.type] = (totals[r.type] ?? 0) + r.total;
    byDay.set(r.day, totals);
  }
  const daily = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, totals]) => ({ day, totals }));
  return { funnel, auxiliary, daily };
}

// ---------------------------------------------------------------------------
// Who may be counted at all: bots, Kyle's own proof traffic, and anyone who
// asked not to be tracked. Decided on the server too, not just in the browser,
// because a header is a request and the browser code is not the only caller.
// ---------------------------------------------------------------------------

const BOT_UA =
  /bot|crawl|spider|slurp|headless|phantom|puppeteer|playwright|selenium|webdriver|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|preview|facebookexternalhit|whatsapp|telegram|discord|slackbot|twitterbot|linkedinbot|embedly|quora link preview|vkshare|curl|wget|python-requests|python-urllib|go-http-client|okhttp|axios|node-fetch|libwww|scrapy|ahrefs|semrush|mj12|dotbot|petalbot|bytespider|gptbot|claudebot|ccbot|dataforseo/i;

export type VisitVerdict = { count: true } | { count: false; reason: 'do_not_track' | 'global_privacy_control' | 'bot' | 'self' | 'no_user_agent' };

export function classifyVisit(input: {
  userAgent?: string | null;
  dnt?: string | null;
  secGpc?: string | null;
  /** Set by Kyle's own browser opt-out (lib/track.ts) or a proof run. Never set for a visitor. */
  self?: boolean;
}): VisitVerdict {
  if (input.self) return { count: false, reason: 'self' };
  if (input.dnt === '1') return { count: false, reason: 'do_not_track' };
  if (input.secGpc === '1') return { count: false, reason: 'global_privacy_control' };
  const ua = (input.userAgent ?? '').trim();
  if (!ua) return { count: false, reason: 'no_user_agent' };
  if (BOT_UA.test(ua)) return { count: false, reason: 'bot' };
  return { count: true };
}

/** The dedupe key for a browser event: the same tab doing the same thing is one count, however often it retries. */
export function browserEventKey(type: string, visit: string, tool?: string): string {
  return `${type}:${visit}${tool ? `:${tool}` : ''}`;
}

// ---------------------------------------------------------------------------
// Activation: cohort-true milestones for companies that signed up in the
// window, computed read-only from the records that prove each milestone.
// Company ids are used to join rows in memory and never appear in the output.
// ---------------------------------------------------------------------------

export interface ActivationCompany {
  id: string;
  created_at: string;
  subscription_status?: string | null;
  /** Presence only is read; the value never leaves this function. */
  stripe_subscription_id?: string | null;
}
export interface ActivationEstimate {
  company_id: string;
  title?: string | null;
  created_at: string;
}
export interface ActivationShare {
  company_id: string;
  proposal_id?: string | null;
  created_at: string;
  decision?: string | null;
  decided_at?: string | null;
}

export interface MilestoneScore {
  /** Companies in the cohort that reached it at any time up to now. */
  reached: number;
  /** reached / cohort. Null for an empty cohort — unknown, not zero. */
  rate: number | null;
  /** Median hours from signup to reaching it, over companies that reached it. Null when none did. */
  median_hours: number | null;
  within_24h: { reached: number; of_mature: number; rate: number | null };
  within_7d: { reached: number; of_mature: number; rate: number | null };
}

const HOUR = 3_600_000;
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return Math.round(value * 10) / 10;
};

/**
 * Milestones: first estimate (activated — a real, non-sample estimate), proposal sent,
 * proposal signed, paid (subscription active, or past_due/canceled with a Stripe
 * subscription on file, meaning it was paid at some point; a canceled trial with no
 * subscription never paid). The 24h/7d rates only count companies old enough to have
 * had the full window (`of_mature`), so yesterday's signups cannot drag a 7-day rate
 * down before they have had seven days. Records dated before signup are ignored and
 * counted in `ignored_before_signup` rather than producing negative times.
 */
export function activationFromRecords(input: {
  companies: ActivationCompany[];
  estimates: ActivationEstimate[];
  shares: ActivationShare[];
  now: Date;
}): {
  cohort: number;
  milestones: Record<'first_estimate' | 'proposal_sent' | 'proposal_signed' | 'paid', MilestoneScore>;
  ignored_before_signup: number;
} {
  const nowMs = input.now.getTime();
  const cohort = input.companies
    .map((c) => ({ ...c, signup: Date.parse(c.created_at) }))
    .filter((c) => !Number.isNaN(c.signup) && c.signup <= nowMs);
  const signupOf = new Map(cohort.map((c) => [String(c.id), c.signup]));
  let ignored = 0;

  const firstAt = (rows: { company_id: string; at: string | null | undefined }[]) => {
    const best = new Map<string, number>();
    for (const r of rows) {
      const signup = signupOf.get(String(r.company_id));
      if (signup === undefined || !r.at) continue;
      const at = Date.parse(r.at);
      if (Number.isNaN(at) || at > nowMs) continue;
      if (at < signup) {
        ignored++;
        continue;
      }
      const held = best.get(String(r.company_id));
      if (held === undefined || at < held) best.set(String(r.company_id), at);
    }
    return best;
  };

  const reachedAt: Record<string, Map<string, number>> = {
    first_estimate: firstAt(
      input.estimates.filter((e) => !e.title?.startsWith(SAMPLE_PREFIX)).map((e) => ({ company_id: e.company_id, at: e.created_at }))
    ),
    proposal_sent: firstAt(input.shares.filter((s) => s.proposal_id).map((s) => ({ company_id: s.company_id, at: s.created_at }))),
    proposal_signed: firstAt(
      input.shares.filter((s) => s.decision === 'accepted').map((s) => ({ company_id: s.company_id, at: s.decided_at ?? s.created_at }))
    ),
  };

  const score = (times: Map<string, number>): MilestoneScore => {
    const hours: number[] = [];
    let within24 = 0;
    let within7 = 0;
    for (const c of cohort) {
      const at = times.get(String(c.id));
      if (at === undefined) continue;
      const h = (at - c.signup) / HOUR;
      hours.push(h);
      // Numerator and denominator are the same mature set, or a young cohort that
      // activated fast could push the rate over 100%.
      if (nowMs - c.signup >= 24 * HOUR && h <= 24) within24++;
      if (nowMs - c.signup >= 24 * 7 * HOUR && h <= 24 * 7) within7++;
    }
    const mature24 = cohort.filter((c) => nowMs - c.signup >= 24 * HOUR).length;
    const mature7 = cohort.filter((c) => nowMs - c.signup >= 24 * 7 * HOUR).length;
    return {
      reached: hours.length,
      rate: rate(hours.length, cohort.length),
      median_hours: median(hours),
      within_24h: { reached: within24, of_mature: mature24, rate: rate(within24, mature24) },
      within_7d: { reached: within7, of_mature: mature7, rate: rate(within7, mature7) },
    };
  };

  // Paid has no honest timestamp in these tables (Stripe holds it), so it is a reached/rate
  // milestone only: median and window fields report the cohort as mature with no times.
  const paidIds = new Set(
    cohort
      .filter(
        (c) =>
          c.subscription_status === 'active' ||
          ((c.subscription_status === 'past_due' || c.subscription_status === 'canceled') && Boolean(c.stripe_subscription_id))
      )
      .map((c) => String(c.id))
  );
  const paid: MilestoneScore = {
    reached: paidIds.size,
    rate: rate(paidIds.size, cohort.length),
    median_hours: null,
    within_24h: { reached: 0, of_mature: 0, rate: null },
    within_7d: { reached: 0, of_mature: 0, rate: null },
  };

  return {
    cohort: cohort.length,
    milestones: {
      first_estimate: score(reachedAt.first_estimate),
      proposal_sent: score(reachedAt.proposal_sent),
      proposal_signed: score(reachedAt.proposal_signed),
      paid,
    },
    ignored_before_signup: ignored,
  };
}
