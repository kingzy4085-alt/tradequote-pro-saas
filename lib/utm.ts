// Building campaign links. The capture side is lib/attribution.ts (first and last tagged touch, kept in the
// visitor's browser and sent with signup as user_metadata.attribution). This side builds the links, and it uses
// the same scrubTag rule, so a link it builds always carries tags the capture side keeps. A tag the capture side
// would drop (an address, a phone number, a URL, spaces) is refused here, loudly, instead of going out silently.
import { scrubTag } from './attribution';

export const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;
export type UtmKey = (typeof UTM_KEYS)[number];

/** Source, medium and campaign are required; content and term are optional. */
export interface UtmTags {
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  utm_content?: string;
  utm_term?: string;
}

/** The same limits AttributionSchema keeps. */
const LIMITS: Record<UtmKey, number> = { utm_source: 100, utm_medium: 100, utm_campaign: 150, utm_content: 150, utm_term: 150 };
const REQUIRED: readonly UtmKey[] = ['utm_source', 'utm_medium', 'utm_campaign'];

export class UtmTagError extends Error {}

/** One tag, cleaned the way the capture side cleans it. Throws when the capture side would drop it. */
export function utmTag(key: UtmKey, value: string): string {
  const clean = scrubTag(value, LIMITS[key]);
  if (!clean) throw new UtmTagError(`${key} must be a short slug (a-z, 0-9, ".", "_", "-"), never an address, phone number, URL or free text`);
  return clean;
}

/**
 * The base link with campaign tags added, in the fixed order source, medium, campaign, content, term.
 * Any utm_* already on the base is replaced; other query parameters (?trade=, ?province=) are kept.
 * Only http(s) links are built.
 */
export function buildUtmUrl(base: string, tags: UtmTags): string {
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    throw new UtmTagError('base must be an absolute http(s) URL');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new UtmTagError('base must be an absolute http(s) URL');
  for (const key of UTM_KEYS) url.searchParams.delete(key);
  for (const key of UTM_KEYS) {
    const value = tags[key];
    if (value === undefined || value === '') {
      if (REQUIRED.includes(key)) throw new UtmTagError(`${key} is required`);
      continue;
    }
    url.searchParams.set(key, utmTag(key, value));
  }
  return url.toString();
}

/** The utm_* tags a link carries, cleaned. Empty when it carries none or is not a URL. */
export function utmTagsOf(link: string): Partial<UtmTags> {
  try {
    const params = new URL(link).searchParams;
    const tags: Partial<UtmTags> = {};
    for (const key of UTM_KEYS) {
      const clean = scrubTag(params.get(key), LIMITS[key]);
      if (clean) tags[key] = clean;
    }
    return tags;
  } catch {
    return {};
  }
}
