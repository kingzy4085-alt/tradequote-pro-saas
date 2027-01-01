// Which channel a trial came from, worked out from what was kept when the company was created. Worked out on every
// read and never stored, so a better rule also reaches old signups. The rules are written out in docs/signup-sources.md.
import type { Attribution } from './attribution';
import { UTM_KEYS } from './utm';

/** In the order the operator page lists ties. */
export const CHANNELS = {
  outreach_email: 'Outreach email',
  facebook_dm: 'Facebook message',
  facebook_group: 'Facebook group',
  facebook_page: 'Facebook page or post',
  facebook: 'Facebook, type unknown',
  linkedin: 'LinkedIn',
  instagram: 'Instagram',
  google: 'Google or other search',
  calculators: 'Free calculators',
  directory: 'Directory listing',
  paid_ad: 'Paid ad',
  other_site: 'Other website',
  told: 'Someone told them',
  direct: 'Direct or unknown',
  not_recorded: 'Not recorded',
} as const;
export type Channel = keyof typeof CHANNELS;

/** The answers to "How did you hear about us?". The value is stored, so never rename one. `channel` is used only when no link or site says. */
export const HEARD_FROM = [
  { value: 'scope_iron_email', label: 'An email from Scope Iron', channel: 'outreach_email' },
  { value: 'facebook_message', label: 'Facebook message', channel: 'facebook_dm' },
  { value: 'facebook_group', label: 'Facebook group', channel: 'facebook_group' },
  { value: 'facebook_page', label: 'Facebook page or post', channel: 'facebook_page' },
  { value: 'linkedin', label: 'LinkedIn', channel: 'linkedin' },
  { value: 'instagram', label: 'Instagram', channel: 'instagram' },
  { value: 'google_search', label: 'Google search', channel: 'google' },
  { value: 'free_calculators', label: 'The free calculators', channel: 'calculators' },
  { value: 'software_directory', label: 'A software directory', channel: 'directory' },
  { value: 'someone_told_me', label: 'Someone told me', channel: 'told' },
  { value: 'somewhere_else', label: 'Somewhere else', channel: null },
] as const satisfies readonly { value: string; label: string; channel: Channel | null }[];
export type HeardFrom = (typeof HEARD_FROM)[number]['value'];

const answerOf = (value: string | null | undefined) => HEARD_FROM.find((h) => h.value === value);

/** The answer in words. One this version doesn't know is shown as no answer. */
export const heardFromLabel = (value: string | null | undefined): string | null => answerOf(value)?.label ?? null;

const OUR_HOSTS = ['scopeiron.ca', 'tradequotepro.vercel.app'];
// Phones report the app itself as the site, such as com.facebook.katana
const MESSENGER_HOSTS = ['messenger.com', 'm.me', 'com.facebook.orca'];
const FACEBOOK_HOSTS = ['facebook.com', 'fb.com', 'fb.me', 'com.facebook.katana'];
const LINKEDIN_HOSTS = ['linkedin.com', 'lnkd.in', 'com.linkedin.android'];
const INSTAGRAM_HOSTS = ['instagram.com', 'com.instagram.android'];
const DIRECTORY_HOSTS = ['g2.com', 'capterra.com', 'capterra.ca', 'getapp.com', 'getapp.ca', 'softwareadvice.com', 'alternativeto.net', 'saashub.com', 'producthunt.com', 'sourceforge.net'];
const SEARCH_HOSTS = ['bing.com', 'duckduckgo.com', 'search.yahoo.com', 'search.brave.com', 'ecosia.org', 'startpage.com', 'qwant.com', 'com.google.android.googlequicksearchbox'];
// Webmail says an email was opened, not whose, so anything else that is known comes first
const MAIL_HOSTS = ['mail.google.com', 'com.google.android.gm', 'outlook.live.com', 'outlook.office.com', 'outlook.office365.com', 'mail.yahoo.com', 'mail.aol.com'];
// The search page only: mail.google.com and docs.google.com are not a search
const GOOGLE_SEARCH = /^(www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/;

const on = (host: string, names: string[]) => names.some((name) => host === name || host.endsWith(`.${name}`));
const isCalculator = (landing?: string) => /^\/(free-calculators|tools)(\/|$)/.test(landing ?? '');

function fromTags({ utm_source: source, utm_medium: medium }: Attribution): Channel {
  if ((source === 'outreach' || source === 'brevo') && medium === 'email') return 'outreach_email';
  if (medium === 'paid_social' || medium === 'cpc' || medium === 'ads') return 'paid_ad';
  if (source === 'facebook' || source === 'fb' || source === 'messenger') {
    if (medium === 'dm') return 'facebook_dm';
    if (medium === 'community') return 'facebook_group';
    if (medium === 'organic-social') return 'facebook_page';
    return 'facebook';
  }
  if (source === 'linkedin' || source === 'google') return source;
  // Instagram itself adds utm_source=ig to a bio link that has no tags
  if (source === 'instagram' || source === 'ig') return 'instagram';
  return medium === 'directory' ? 'directory' : 'other_site';
}

function fromReferrer(host: string, landing?: string): Channel {
  if (on(host, MESSENGER_HOSTS)) return 'facebook_dm';
  if (on(host, FACEBOOK_HOSTS)) return 'facebook';
  if (on(host, LINKEDIN_HOSTS)) return 'linkedin';
  if (on(host, INSTAGRAM_HOSTS)) return 'instagram';
  if (on(host, DIRECTORY_HOSTS)) return 'directory';
  if (GOOGLE_SEARCH.test(host) || on(host, SEARCH_HOSTS)) return isCalculator(landing) ? 'calculators' : 'google';
  return 'other_site';
}

/** Answers that don't contradict the channel beside them: a vaguer name for it, or the other half of the same visit. */
const AGREES: Partial<Record<Channel, readonly Channel[]>> = {
  facebook: ['facebook_dm', 'facebook_group', 'facebook_page'],
  google: ['calculators'],
  calculators: ['google'],
  paid_ad: ['facebook_page', 'instagram', 'linkedin', 'google'],
  other_site: ['directory'],
};

export interface SignupChannel {
  channel: Channel;
  /** What decided it: a tagged link, the site that linked to us, the page they landed on, their own answer, or nothing. */
  basis: 'link' | 'site' | 'landing' | 'answer' | 'none';
  /** The site's name, where the channel alone doesn't say. */
  site?: string;
  /** Their answer names a different channel. Both are shown, and neither is corrected. */
  differs: boolean;
}

/** First match wins. The first visit decides if it had tags or came from another site, otherwise the first tagged link. */
export function signupChannel(a: Attribution, heardFrom?: string | null): SignupChannel {
  const answer = answerOf(heardFrom)?.channel ?? null;
  const found = (channel: Channel, basis: SignupChannel['basis'], site?: string): SignupChannel => ({
    channel,
    basis,
    ...(site && (['directory', 'other_site', 'paid_ad'].includes(channel) || (channel === 'google' && basis === 'site')) ? { site } : {}),
    differs: basis !== 'answer' && answer !== null && answer !== channel && !AGREES[channel]?.includes(answer),
  });
  const referrer = a.referrer && !on(a.referrer, [...OUR_HOSTS, ...MAIL_HOSTS]) ? a.referrer : undefined;
  // first_tagged_at is only there when the tags came after the first visit
  const taggedLater = Boolean(a.first_tagged_at);
  if (UTM_KEYS.some((key) => a[key]) && !(taggedLater && referrer)) return found(fromTags(a), 'link', a.utm_source);
  if (referrer) return found(fromReferrer(referrer, a.landing), 'site', referrer);
  if (isCalculator(a.landing)) return found('calculators', 'landing');
  if (answer) return found(answer, 'answer');
  if (a.referrer && on(a.referrer, MAIL_HOSTS)) return found('other_site', 'site', a.referrer);
  const kept = Object.values(a).some(Boolean) || Boolean(heardFrom);
  return { channel: kept ? 'direct' : 'not_recorded', basis: 'none', differs: false };
}

/** The last tagged link, as "facebook / dm / launch-sk-ab / fb-dm", or null. A record with only a first link shows that one. */
export function lastLink(a: Attribution): string | null {
  const last = [a.last_utm_source, a.last_utm_medium, a.last_utm_campaign, a.last_utm_content].filter(Boolean);
  const link = last.length ? last : [a.utm_source, a.utm_medium, a.utm_campaign, a.utm_content].filter(Boolean);
  return link.length ? link.join(' / ') : null;
}

const BASIS: Record<SignupChannel['basis'], string | null> = {
  link: 'from the link',
  site: 'from the site they came from',
  landing: 'from the first page they opened',
  answer: 'from their own answer',
  none: null,
};
export const channelLabel = ({ channel, site }: SignupChannel): string => (site ? `${CHANNELS[channel]} (${site})` : CHANNELS[channel]);
export const basisLabel = ({ basis }: SignupChannel): string | null => BASIS[basis];

/** For the new-company email. */
export function describeSource(source: { attribution: Attribution; heard_from: string | null }): string {
  const found = signupChannel(source.attribution, source.heard_from);
  const basis = basisLabel(found);
  return `Came from: ${channelLabel(found)}${basis ? `, ${basis}` : ''}. Their answer: ${heardFromLabel(source.heard_from) ?? 'none given'}${found.differs ? ' (differs)' : ''}.`;
}
