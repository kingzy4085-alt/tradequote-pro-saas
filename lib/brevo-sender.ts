/**
 * The first address cold outreach went out from. Send-log rows that name no sender belong to it.
 * Which addresses may send is set in lib/sending-domains.json. Brevo refuses one it hasn't verified, unless its whole
 * domain is authenticated.
 */
export const OUTREACH_SENDER = 'outreach@scopeiron.ca';

/**
 * Every address Brevo will send from: its verified senders, plus any of `addresses` that it doesn't list but whose
 * domain it has authenticated. Brevo accepts every address on such a domain, whether or not anyone added it as a
 * sender. An address it lists as switched off stays out. Null when Brevo can't be asked. Reads only.
 */
export async function verifiedSenders(addresses: string[]): Promise<Set<string> | null> {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  if (!apiKey) return null;
  // A reply without the list is an answer nobody gave, not an empty list
  const list = async <T>(path: string, key: string): Promise<T[]> => {
    const res = await fetch(`https://api.brevo.com/v3/${path}`, { headers: { 'api-key': apiKey, accept: 'application/json' }, signal: AbortSignal.timeout(10_000) });
    const rows = res.ok ? ((await res.json()) as Record<string, unknown> | null)?.[key] : undefined;
    if (!Array.isArray(rows)) throw new Error(`${path}: HTTP ${res.status}${res.ok ? ` without ${key}` : ''}`);
    return rows as T[];
  };
  const tidy = (s?: string) => (s ?? '').trim().toLowerCase();
  try {
    const senders = await list<{ email?: string; active?: boolean }>('senders', 'senders');
    const verified = new Set(senders.filter((s) => s.active === true && s.email).map((s) => tidy(s.email)));
    const listed = new Set(senders.map((s) => tidy(s.email)));
    const unlisted = addresses.filter((a) => !listed.has(a));
    if (unlisted.length) {
      const domains = await list<{ domain_name?: string; authenticated?: boolean }>('senders/domains', 'domains');
      const authenticated = new Set(domains.filter((d) => d.authenticated === true && d.domain_name).map((d) => tidy(d.domain_name)));
      for (const a of unlisted) if (authenticated.has(a.slice(a.lastIndexOf('@') + 1))) verified.add(a);
    }
    return verified;
  } catch (err) {
    console.warn('Brevo could not say which senders are verified:', err instanceof Error ? err.message : 'network error');
    return null;
  }
}
