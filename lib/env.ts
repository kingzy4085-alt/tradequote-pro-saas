// Server-side configuration. Each getter throws a clear error when a required
// variable is missing, instead of failing later with an opaque network error.

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

// Conservative on purpose: whatever passes is safe to put after "mailto:" as it is
const PLAIN_ADDRESS = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

/** The bare address from "help@x.ca" or "Support <help@x.ca>". Anything else, blank included, is no address. */
function emailAddress(value: string | undefined): string | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  const address = (/<([^<>]*)>$/.exec(text)?.[1] ?? text).trim();
  return PLAIN_ADDRESS.test(address) ? address : undefined;
}

export const env = {
  supabaseUrl: () => required('NEXT_PUBLIC_SUPABASE_URL'),
  supabaseAnonKey: () => required('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
  supabaseServiceRoleKey: () => required('SUPABASE_SERVICE_ROLE_KEY'),
  siteUrl: () => (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  stripeSecretKey: () => required('STRIPE_SECRET_KEY'),
  stripeWebhookSecret: () => required('STRIPE_WEBHOOK_SECRET'),
  stripePriceId: () => required('STRIPE_PRICE_ID'),
  geminiApiKey: () => required('GEMINI_API_KEY'),
  /** Model for the assistant and AI estimates. Confirm the exact ID in Google AI Studio. */
  geminiModel: () => process.env.AI_MODEL || 'gemini-4-hydrogen',
  /** Reads voice notes and scope documents. Must accept audio, PDF and images. */
  geminiMediaModel: () => process.env.AI_MEDIA_MODEL || 'gemini-3.5-flash-lite',
  /** Optional backup when Gemini's free tier is busy. */
  groqApiKey: () => required('GROQ_API_KEY'),
  groqModel: () => process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
  cronSecret: () => required('CRON_SECRET'),
  /** Brevo transactional email key. */
  brevoApiKey: () => required('BREVO_API_KEY'),
  emailFrom: () => required('EMAIL_FROM'),
  emailReplyTo: () => process.env.EMAIL_REPLY_TO || undefined,
  businessName: () => required('BUSINESS_NAME'),
  businessAddress: () => required('BUSINESS_MAILING_ADDRESS'),
  /** Signs unsubscribe links; falls back to CRON_SECRET so one secret is enough to start. */
  unsubscribeSecret: () => process.env.UNSUBSCRIBE_SECRET || required('CRON_SECRET'),
  /**
   * The same secret with no fallback, for links only this server may make: n8n holds CRON_SECRET too.
   * Without one, emailed proposals get an ordinary random link and no reminders.
   */
  proposalLinkSecret: () => process.env.UNSUBSCRIBE_SECRET?.trim() || undefined,
  /** Who hears when the daily automation fails or goes quiet. Optional: without one it is only logged. */
  operatorEmail: () => process.env.OPERATOR_EMAIL || process.env.EMAIL_REPLY_TO || undefined,
  /**
   * Sign-in addresses that may open the operator pages: OPERATOR_EMAIL, plus any in the optional, comma-separated
   * OPERATOR_LOGIN_EMAIL. Never EMAIL_REPLY_TO: a shared reply address is not a person. Neither set means nobody.
   */
  operatorLogins: () => [process.env.OPERATOR_EMAIL, ...(process.env.OPERATOR_LOGIN_EMAIL ?? '').split(',')].flatMap((value) => emailAddress(value)?.toLowerCase() ?? []),
  /**
   * Where customers write for help: SUPPORT_EMAIL, else EMAIL_REPLY_TO. Optional: without one, error
   * screens tell people to contact the company that set up their account.
   */
  supportEmail: () => {
    // A personal free-mail address must never become the public support address,
    // even if it is pasted into SUPPORT_EMAIL / EMAIL_REPLY_TO by mistake.
    const freeMail = /@(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|aol|protonmail|proton)\.[a-z.]+$/i;
    const candidates = [emailAddress(process.env.SUPPORT_EMAIL), emailAddress(process.env.EMAIL_REPLY_TO)];
    const address = candidates.find((a) => a && !freeMail.test(a));
    if (!address) return candidates.some(Boolean) ? 'support@scopeiron.ca' : undefined;
    // Public support is support@scopeiron.ca; hello@ is an internal alias and never shown to customers.
    return address.toLowerCase() === 'hello@scopeiron.ca' ? 'support@scopeiron.ca' : address;
  },
};



