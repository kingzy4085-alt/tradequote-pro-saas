/**
 * The first address cold outreach went out from. Send-log rows that name no sender belong to it.
 * Which addresses may send is set in lib/sending-domains.json. Brevo refuses to send from one it hasn't verified.
 */
export const OUTREACH_SENDER = 'outreach@scopeiron.ca';

/** Every sender address Brevo has verified: null when it can't be asked. Reads only. */
export async function verifiedSenders(): Promise<Set<string> | null> {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  if (!apiKey) return null;
  try {
    const res = await fetch('https://api.brevo.com/v3/senders', { headers: { 'api-key': apiKey, accept: 'application/json' }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const { senders = [] } = (await res.json()) as { senders?: { email?: string; active?: boolean }[] };
    return new Set(senders.filter((s) => s.active === true && s.email).map((s) => s.email!.trim().toLowerCase()));
  } catch {
    return null;
  }
}
