// Where a visitor came from and which trade and province they were pricing. Kept in the visitor's own browser
// until they ask for a breakdown or sign up, then sent with that. Nothing is sent to anyone else.
//
// Privacy rules, enforced here so every caller (browser, leads, signup metadata, /api/events) gets them:
// a campaign tag is a short slug, never a person. Anything that looks like an email address, a phone
// number, a URL, or free text with spaces is dropped, not stored. The referrer is a host name only and
// the landing page is a path only, so a query string someone else put PII in can never ride along.
import { z } from 'zod';

export const TRADE_IDS = ['electrical', 'plumbing', 'hvac', 'carpentry'] as const;

/**
 * A campaign tag worth keeping, or undefined. Tags are slugs Kyle writes himself
 * (`outreach`, `step1-electrical`, `subject-a`): lowercase letters, digits, `-`, `_`, `.`.
 * An `@`, a run of 7+ digits (a phone number), a URL, or spaces means somebody put a
 * person in the tag, and a person is never stored as attribution.
 */
export function scrubTag(value: unknown, max = 100): string | undefined {
  if (typeof value !== 'string') return undefined;
  const tag = value.trim().toLowerCase();
  if (!tag || tag.length > max) return undefined;
  if (tag.includes('@') || tag.includes('://') || /\s/.test(tag)) return undefined;
  if (/\d{7,}/.test(tag.replace(/[-.]/g, ''))) return undefined;
  return /^[a-z0-9][a-z0-9._-]*$/.test(tag) ? tag : undefined;
}

/** The other site's host name only. A full referrer URL (path and query included) is cut down to its host. */
export function scrubReferrer(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  let host = value.trim().toLowerCase();
  try {
    host = new URL(host.includes('://') ? host : `https://${host}`).host;
  } catch {
    return undefined;
  }
  host = host.replace(/:\d+$/, '');
  // A host name, not an IP address and not something with a person in it.
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host)) return undefined;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return undefined;
  return host.slice(0, 200);
}

/** A landing path only: no query, no fragment, slug characters only. */
export function scrubLanding(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const path = value.trim().split(/[?#]/)[0].toLowerCase();
  return /^\/[a-z0-9/-]*$/.test(path) && path.length <= 200 ? path : undefined;
}

const tag = (max: number) =>
  z
    .unknown()
    .transform((v) => scrubTag(v, max))
    .optional();
const stamp = z
  .unknown()
  .transform((v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : undefined))
  .optional();

export const AttributionSchema = z
  .object({
    // First tagged touch. See firstTouch: an untagged first visit keeps its landing/first_seen and
    // first_tagged_at says when the campaign actually arrived, so "first-touch campaign" is never
    // quietly claiming a campaign was there from the very first page.
    utm_source: tag(100),
    utm_medium: tag(100),
    utm_campaign: tag(150),
    utm_content: tag(150),
    utm_term: tag(150),
    first_tagged_at: stamp,
    // Last tagged touch, kept beside the first so the two can be compared honestly instead of
    // one overwriting the other. Untagged visits never overwrite these.
    last_utm_source: tag(100),
    last_utm_medium: tag(100),
    last_utm_campaign: tag(150),
    last_utm_content: tag(150),
    last_utm_term: tag(150),
    last_landing: z.unknown().transform(scrubLanding).optional(),
    last_tagged_at: stamp,
    /** First page seen, without its query. */
    landing: z.unknown().transform(scrubLanding).optional(),
    /** The other site's host name only. */
    referrer: z.unknown().transform(scrubReferrer).optional(),
    first_seen: stamp,
    trade: z
      .unknown()
      .transform((v) => (typeof v === 'string' && (TRADE_IDS as readonly string[]).includes(v) ? v : undefined))
      .optional(),
    province: z
      .unknown()
      .transform((v) => (typeof v === 'string' && /^[a-z]{2}$/i.test(v.trim()) ? v.trim().toUpperCase() : undefined))
      .optional(),
    tool: tag(80),
    /** The last quote built, as link parameters. See lib/quote-link.ts. Never sent with an analytics event. */
    quote: z.string().max(400).optional().catch(undefined),
  })
  .catch({});
export type Attribution = z.infer<typeof AttributionSchema>;

const KEY = 'sip-attribution';
const KEEP_MS = 90 * 24 * 60 * 60 * 1000;
const UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;
const LAST = {
  utm_source: 'last_utm_source',
  utm_medium: 'last_utm_medium',
  utm_campaign: 'last_utm_campaign',
  utm_content: 'last_utm_content',
  utm_term: 'last_utm_term',
} as const;

export function readAttribution(): Attribution {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? '{}');
    if (saved.first_seen && Date.now() - Date.parse(saved.first_seen) > KEEP_MS) return {};
    return AttributionSchema.parse(saved);
  } catch {
    return {}; // private mode, or storage switched off
  }
}

/** Adds what the visitor is pricing now. The merged record is scrubbed before it is saved. */
export function noteAttribution(patch: Attribution): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(AttributionSchema.parse({ ...readAttribution(), ...patch })));
  } catch {
    // storage is off: signup still works, just without this
  }
}

type Page = { search: string; pathname: string; referrer: string; host: string; now: string };

function tagsFrom(search: string): Attribution {
  const params = new URLSearchParams(search);
  const tags: Attribution = {};
  for (const key of UTM) {
    const clean = scrubTag(params.get(key), key === 'utm_source' || key === 'utm_medium' ? 100 : 150);
    if (clean) tags[key] = clean;
  }
  return tags;
}

/**
 * The first visit wins, except that a tagged link later on fills in an untagged first visit.
 * That fill-in is labelled with first_tagged_at rather than pretending the campaign was
 * there at first_seen, and the original landing page is kept.
 */
export function firstTouch(saved: Attribution, page: Page): Attribution {
  const params = new URLSearchParams(page.search);
  const tags = tagsFrom(page.search);
  // A page or link for one trade, such as /electrical or ?trade=electrical. The carpenter page's path is
  // /general-carpenter while its trade id is carpentry, so its path is translated before the check.
  const path = page.pathname.slice(1);
  const trade = [params.get('trade'), path === 'general-carpenter' ? 'carpentry' : path].find((t) => t && (TRADE_IDS as readonly string[]).includes(t));
  const forTrade: Attribution = trade && !saved.trade ? { trade } : {};
  let referrer: string | undefined;
  try {
    const host = new URL(page.referrer).host;
    if (host !== page.host) referrer = scrubReferrer(host);
  } catch {
    // no referrer
  }
  if (!saved.first_seen) return { ...saved, ...tags, ...forTrade, landing: scrubLanding(page.pathname), referrer, first_seen: page.now };
  if (Object.keys(tags).length && !UTM.some((k) => saved[k])) {
    return { ...saved, ...tags, ...forTrade, first_tagged_at: page.now };
  }
  return { ...saved, ...forTrade };
}

/**
 * The most recent tagged arrival, as a patch to merge over what is saved. Returns {} for an
 * untagged page, so ordinary browsing never erases the last campaign that brought someone back.
 * A tag this link lacks is set to undefined, or the merge would keep the one from the link before it
 * and describe a link that never existed.
 */
export function lastTouch(page: { search: string; pathname: string; now: string }): Attribution {
  const tags = tagsFrom(page.search);
  if (!Object.keys(tags).length) return {};
  const patch: Attribution = { last_landing: scrubLanding(page.pathname), last_tagged_at: page.now };
  for (const key of UTM) patch[LAST[key]] = tags[key];
  return patch;
}

/** Only what they were pricing: all that leaves a browser that asks not to be tracked, so their quote still comes along. */
export function withoutSource(a: Attribution): Attribution {
  return { trade: a.trade, province: a.province, tool: a.tool, quote: a.quote };
}

/** Only where they came from: the link tags, the other site, the first page and when. */
export function sourceOnly(a: Attribution): Attribution {
  return { ...a, trade: undefined, province: undefined, tool: undefined, quote: undefined };
}

/** How to describe this record's attribution without overstating it. */
export function touchSummary(a: Attribution): {
  model: 'first_tagged_and_last_tagged' | 'first_tagged_only' | 'untagged';
  first_campaign: string | null;
  last_campaign: string | null;
  same_campaign: boolean | null;
  campaign_arrived_after_first_visit: boolean;
} {
  const first = a.utm_campaign ?? null;
  const last = a.last_utm_campaign ?? null;
  return {
    model: last ? 'first_tagged_and_last_tagged' : first ? 'first_tagged_only' : 'untagged',
    first_campaign: first,
    last_campaign: last,
    same_campaign: first && last ? first === last : null,
    campaign_arrived_after_first_visit: Boolean(a.first_tagged_at && a.first_seen && a.first_tagged_at > a.first_seen),
  };
}
