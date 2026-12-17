/** The address cold outreach goes out from. Brevo refuses to send from one it hasn't verified. */
export const OUTREACH_SENDER = 'outreach@scopeiron.ca';

/** Whether Brevo has the outreach address as a verified sender: null when it can't be asked. Reads only. */
export async function senderVerified(): Promise<boolean | null> {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  if (!apiKey) return null;
  try {
    const res = await fetch('https://api.brevo.com/v3/senders', { headers: { 'api-key': apiKey, accept: 'application/json' }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const { senders = [] } = (await res.json()) as { senders?: { email?: string; active?: boolean }[] };
    return senders.some((s) => s.email?.trim().toLowerCase() === OUTREACH_SENDER && s.active === true);
  } catch {
    return null;
  }
}
