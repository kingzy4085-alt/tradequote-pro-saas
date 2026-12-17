// Where a visitor came from and which trade and province they were pricing. Kept in the visitor's own browser
// until they ask for a breakdown or sign up, then sent with that. Nothing is sent to anyone else.
import { z } from 'zod';

const text = (max: number) => z.string().trim().max(max).optional().catch(undefined);

export const AttributionSchema = z
  .object({
    utm_source: text(100),
    utm_medium: text(100),
    utm_campaign: text(150),
    utm_content: text(150),
    utm_term: text(150),
    /** First page seen, without its query. */
    landing: text(200),
    /** The other site's host name only. */
    referrer: text(200),
    first_seen: text(40),
    trade: text(40),
    province: text(10),
    tool: text(80),
    /** The last quote built, as link parameters. See lib/quote-link.ts. */
    quote: text(400),
  })
  .catch({});
export type Attribution = z.infer<typeof AttributionSchema>;

const KEY = 'sip-attribution';
const KEEP_MS = 90 * 24 * 60 * 60 * 1000;
const TRADE_IDS = ['electrical', 'plumbing', 'hvac', 'carpentry'];
const UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;

export function readAttribution(): Attribution {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? '{}');
    if (saved.first_seen && Date.now() - Date.parse(saved.first_seen) > KEEP_MS) return {};
    return AttributionSchema.parse(saved);
  } catch {
    return {}; // private mode, or storage switched off
  }
}

/** Adds what the visitor is pricing now. */
export function noteAttribution(patch: Attribution): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...readAttribution(), ...patch }));
  } catch {
    // storage is off: signup still works, just without this
  }
}

/** The first visit wins, except that a tagged link later on replaces an untagged first visit. */
export function firstTouch(saved: Attribution, page: { search: string; pathname: string; referrer: string; host: string; now: string }): Attribution {
  const params = new URLSearchParams(page.search);
  const tags: Attribution = {};
  for (const key of UTM) if (params.get(key)) tags[key] = params.get(key)!.slice(0, 100);
  // A page or link for one trade, such as /electrical or ?trade=electrical
  const trade = [params.get('trade'), page.pathname.slice(1)].find((t) => t && TRADE_IDS.includes(t));
  const forTrade: Attribution = trade && !saved.trade ? { trade } : {};
  let referrer: string | undefined;
  try {
    const host = new URL(page.referrer).host;
    if (host !== page.host) referrer = host;
  } catch {
    // no referrer
  }
  if (!saved.first_seen) return { ...saved, ...tags, ...forTrade, landing: page.pathname, referrer, first_seen: page.now };
  return Object.keys(tags).length && !UTM.some((k) => saved[k]) ? { ...saved, ...tags, ...forTrade } : { ...saved, ...forTrade };
}
