// The cold-email funnel by campaign, step and trade: sent, delivered, opened, clicked, then what happened on the
// site, up to a started trial. Counts only: addresses and ids join rows in memory and are never returned.
// Read by GET /api/cron/scoreboard. Definitions and limits: docs/funnel-scoreboard.md.
import { normalizeMessageId } from './brevo-events';
import { campaignOfSend } from './outreach-sequence';

export interface FunnelSend { id: string; lead_id: string; template: string; provider_message_id: string | null; created_at: string }
export interface FunnelEmailEvent { provider_message_id: string | null; event: string; proxy_open: boolean; link_path: string | null; occurred_at: string }
export interface FunnelSiteEvent { key: string; type: string; campaign: string | null; data: Record<string, unknown> | null; occurred_at: string }

/**
 * When each number began to be recorded in production. Emails land on a calculator page, and the trial buttons
 * there were first counted on the evening of December 29 (Regina); the signup form on December 28.
 */
export const RECORDED_FROM = {
  email_events: Date.parse('2026-12-26T06:00:00Z'),
  signup_steps: Date.parse('2026-12-28T10:40:00Z'),
  trial_button: Date.parse('2026-12-30T03:35:00Z'),
};

// What a mail scanner did, not a person. supabase/queries/utm_campaign_scoreboard.sql repeats these rules: change both together.
/** Opened or clicked this soon after delivery. */
export const AUTOMATIC_MS = 60_000;

/** The page and the unsubscribe link opened this close together, however late it came: some scan twice. */
export const SCAN_PAIR_MS = 3_000;

/** Some run a real browser, which shows up as a site visit this soon after the scanner's own click. */
export const SCAN_VISIT_MS = 30_000;

export const OUTREACH_STEPS = ['sent', 'delivered', 'opened', 'clicked', 'site_visits', 'trial_button', 'signup_started', 'signup_submitted', 'trial_started'] as const;
type Step = (typeof OUTREACH_STEPS)[number];
/** Shown beside the steps, never used to work out the drop. */
type Extra = 'opened_incl_proxy' | 'automatic_opens' | 'automatic_clicks' | 'automatic_visits' | 'unsubscribe_clicks' | 'bounced' | 'calculator_used';
export type OutreachCounts = Record<Step | Extra, number>;
export interface OutreachRow extends OutreachCounts { campaign: string; step: number; trade: string }
export interface Drop { from: Step; to: Step; from_count: number; to_count: number; lost: number; small_sample: boolean }
export interface FunnelWindow { since: number; until: number }

const SITE_STEPS: Record<string, Step | 'calculator_used'> = {
  landing_viewed: 'site_visits',
  calculator_started: 'calculator_used',
  trial_cta_click: 'trial_button',
  signup_started: 'signup_started',
  signup_submitted: 'signup_submitted',
  trial_started: 'trial_started',
};
export const SITE_EVENT_TYPES = Object.keys(SITE_STEPS);
const CAMPAIGN = /^step([123])-(electrical|plumbing|hvac|carpenter|general)$/;
const SMALL = 30;

const empty = (): OutreachCounts => ({
  sent: 0, delivered: 0, opened: 0, clicked: 0, site_visits: 0, trial_button: 0, signup_started: 0, signup_submitted: 0, trial_started: 0,
  opened_incl_proxy: 0, automatic_opens: 0, automatic_clicks: 0, automatic_visits: 0, unsubscribe_clicks: 0, bounced: 0, calculator_used: 0,
});

/** The email a visitor came from: the last tagged link if it was one of ours, else the first. Null for other traffic. */
function emailCampaign(e: FunnelSiteEvent): string | null {
  for (const c of [e.data?.last_utm_campaign, e.campaign]) if (typeof c === 'string' && CAMPAIGN.test(c)) return c;
  return null;
}

/** `type:visit[:tool]` to the visit, so one tab pressing two trial buttons is one. Records keep their own key. */
const unitOf = (e: FunnelSiteEvent) => (e.type === 'trial_started' ? e.key : e.key.split(':').slice(0, 2).join(':'));

/** The step after the click that loses the most. Null when nobody clicked or visited, or nothing was lost. */
export function biggestDrop(c: OutreachCounts, skip: Step[] = []): Drop | null {
  const steps = OUTREACH_STEPS.slice(OUTREACH_STEPS.indexOf('clicked')).filter((s) => !skip.includes(s));
  let worst: Drop | null = null;
  for (let i = 0; i < steps.length - 1; i++) {
    const [from, to] = [steps[i], steps[i + 1]];
    const lost = c[from] - c[to];
    if (lost > (worst?.lost ?? 0)) worst = { from, to, from_count: c[from], to_count: c[to], lost, small_sample: c[from] < SMALL };
  }
  return worst;
}

export function buildOutreachFunnel(input: { sends: FunnelSend[]; trades: Map<string, string | null>; emailEvents: FunnelEmailEvent[]; siteEvents: FunnelSiteEvent[]; window: FunnelWindow }) {
  // The drop compares only what was recorded over the same stretch of time: a click after the window, or a visit
  // from before the signup form was counted, would show a loss that never happened.
  const compareFrom = Math.max(input.window.since, RECORDED_FROM.signup_steps);
  const comparable = (iso: string) => Date.parse(iso) >= compareFrom && Date.parse(iso) < input.window.until;
  const compared = empty();
  const rows = new Map<string, OutreachCounts>();
  const at = (campaign: string) => {
    const row = rows.get(campaign) ?? empty();
    rows.set(campaign, row);
    return row;
  };

  const sends = new Map<string, { campaign: string; sentAt: number }>();
  for (const s of input.sends) {
    const campaign = campaignOfSend(s.template, input.trades.get(s.lead_id));
    at(campaign).sent++;
    const id = normalizeMessageId(s.provider_message_id);
    if (id) sends.set(id, { campaign, sentAt: Date.parse(s.created_at) });
  }

  const perMessage = new Map<string, FunnelEmailEvent[]>();
  for (const e of input.emailEvents) {
    const id = normalizeMessageId(e.provider_message_id);
    if (!id || !sends.has(id)) continue;
    perMessage.set(id, [...(perMessage.get(id) ?? []), e]);
  }
  /** Every click on each campaign's page link, and whether a scanner made it. */
  const pageClicks = new Map<string, { at: number; scanner: boolean }[]>();
  for (const [id, events] of perMessage) {
    const { campaign, sentAt } = sends.get(id)!;
    const row = at(campaign);
    const deliveredAt = Math.min(...events.filter((e) => e.event === 'delivered').map((e) => Date.parse(e.occurred_at)));
    const from = Number.isFinite(deliveredAt) ? deliveredAt : sentAt;
    const clicks = events.filter((e) => e.event === 'clicked');
    const isUnsubscribe = (e: FunnelEmailEvent) => (e.link_path ?? '').includes('/unsubscribe');
    const tooSoon = (e: FunnelEmailEvent) => Date.parse(e.occurred_at) - from < AUTOMATIC_MS;
    const together = (a: FunnelEmailEvent, b: FunnelEmailEvent) => Math.abs(Date.parse(a.occurred_at) - Date.parse(b.occurred_at)) <= SCAN_PAIR_MS;
    const automatic = (e: FunnelEmailEvent) => tooSoon(e) || clicks.some((o) => isUnsubscribe(o) !== isUnsubscribe(e) && together(o, e));
    const pages = clicks.filter((e) => !isUnsubscribe(e));
    const scanned = clicks.filter(automatic);
    const read = pages.some((e) => !automatic(e));
    if (!pageClicks.has(campaign)) pageClicks.set(campaign, []);
    for (const e of pages) pageClicks.get(campaign)!.push({ at: Date.parse(e.occurred_at), scanner: automatic(e) });
    const opens = events.filter((e) => e.event === 'opened');
    const direct = opens.filter((e) => !e.proxy_open);
    // Whatever was opened or clicked did arrive, even if the delivery notice never reached us
    if (events.some((e) => e.event !== 'bounced')) row.delivered++;
    // Someone who clicked the page had opened the email, however fast
    if (direct.length && (read || direct.some((e) => !tooSoon(e) && !scanned.some((c) => together(c, e))))) row.opened++;
    else if (direct.length) row.automatic_opens++;
    if (opens.length) row.opened_incl_proxy++;
    if (pages.some((e) => !automatic(e) && comparable(e.occurred_at))) compared.clicked++;
    if (read) row.clicked++;
    else if (pages.length) row.automatic_clicks++;
    if (clicks.some((e) => !pages.includes(e) && !automatic(e))) row.unsubscribe_clicks++;
    if (events.some((e) => e.event === 'bounced')) row.bounced++;
  }

  // A scanner opens the page and leaves, so a visit that went on to use something was a person
  const used = new Set(input.siteEvents.filter((e) => e.type !== 'landing_viewed').map((e) => e.key.split(':')[1]));
  /** The last click on that campaign's link in the seconds before the visit is the one that led to it. */
  const scannerVisit = (campaign: string, e: FunnelSiteEvent) => {
    const visitedAt = Date.parse(e.occurred_at);
    const before = (pageClicks.get(campaign) ?? []).filter((c) => c.at <= visitedAt && visitedAt - c.at <= SCAN_VISIT_MS);
    return before.length > 0 && before.reduce((a, b) => (b.at > a.at ? b : a)).scanner && !used.has(e.key.split(':')[1]);
  };
  const other = empty();
  const seen = new Set<string>();
  for (const e of input.siteEvents) {
    const step = SITE_STEPS[e.type];
    const unit = unitOf(e);
    if (!step || seen.has(unit)) continue;
    seen.add(unit);
    const campaign = emailCampaign(e);
    if (campaign && step === 'site_visits' && scannerVisit(campaign, e)) {
      at(campaign).automatic_visits++;
      continue;
    }
    (campaign ? at(campaign) : other)[step]++;
    if (campaign && comparable(e.occurred_at)) compared[step]++;
  }

  const list: OutreachRow[] = [...rows].map(([campaign, counts]) => {
    const [, step, trade] = CAMPAIGN.exec(campaign)!;
    return { campaign, step: Number(step), trade, ...counts };
  });
  list.sort((a, b) => a.step - b.step || a.trade.localeCompare(b.trade));
  const total = empty();
  for (const row of list) for (const k of Object.keys(total) as (keyof OutreachCounts)[]) total[k] += row[k];
  const { site_visits, calculator_used, trial_button, signup_started, signup_submitted, trial_started } = other;
  const skipped: Step[] = compareFrom < RECORDED_FROM.trial_button ? ['trial_button'] : [];
  return {
    total,
    biggest_drop_after_click: biggestDrop(compared, skipped),
    /** What the drop was worked out from. A step in `skipped_steps` was not recorded for all of that time. */
    drop_basis: { from: new Date(compareFrom).toISOString(), skipped_steps: skipped, clicked: compared.clicked, site_visits: compared.site_visits, trial_button: compared.trial_button, signup_started: compared.signup_started, signup_submitted: compared.signup_submitted, trial_started: compared.trial_started },
    /** Numbers that were not recorded for the whole window: a 0 there can mean not measured. */
    partly_measured: Object.entries(RECORDED_FROM).filter(([, from]) => input.window.since < from).map(([name, from]) => ({ name, recorded_from: new Date(from).toISOString() })),
    campaigns: list,
    /** Visits and signups that no outreach email led to. */
    other_traffic: { site_visits, calculator_used, trial_button, signup_started, signup_submitted, trial_started },
  };
}
