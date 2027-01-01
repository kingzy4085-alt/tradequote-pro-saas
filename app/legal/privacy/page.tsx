import { pageMeta } from '@/components/marketing/seo';
import { env } from '@/lib/env';

export const metadata = pageMeta({ title: 'Privacy information', description: 'What Scope Iron Pro collects, which providers can receive customer or visitor data, and how to reach us in writing.', path: '/legal/privacy' });

/**
 * Every provider that can receive customer or visitor data, named with what it
 * is used for. Keep this in step with the code: a new provider, or a new use
 * of one, belongs here in the same change that wires it up.
 */
const PROVIDERS: readonly [name: string, use: string][] = [
  ['Cloudflare', 'DNS and edge security for scopeiron.ca; its web analytics script is allowed by the site security policy if enabled.'],
  ['Vercel', 'Hosts the application and serves scopeiron.ca.'],
  ['Supabase', 'Authentication, the company database and uploaded file storage.'],
  ['Stripe', 'Subscription billing. Card details go to Stripe, not to us.'],
  ['Brevo', 'Transactional and account email, including proposals, proposal reminders, trial and support-related messages.'],
  ['Google Gemini', 'Primary AI provider: AI Assistant questions, and voice notes and scope documents you submit for estimate drafting.'],
  ['Groq', 'Backup AI provider for the AI Assistant when Gemini is unavailable.'],
  ['Sentry', 'Error reporting, when enabled, so faults can be found and fixed.'],
  ['n8n', 'Automation scheduling and event delivery for operational workflows.'],
];

export default function PrivacyPage() {
  const supportEmail = env.supportEmail() ?? 'support@scopeiron.ca';

  return (
    <>
      <h1>Privacy information</h1>
      <p>Last updated: January 1, 2027. Scope Iron Pro is operated by Scope Iron, Moose Jaw, Saskatchewan, Canada.</p>
      <p>
        The application handles account details and information entered by a company, including estimates, proposals, project and employee records, timecards, safety records, uploaded files and company logos. Company records are protected by company-scoped access controls and role permissions, and are used only to provide the service.
      </p>
      <h2>Proposals sent by email</h2>
      <p>
        When a company emails you a proposal through the application, we keep your email address with it and may send up to two reminders on that company&apos;s behalf, on day 2 and day 5, until you answer or the proposal expires. Each reminder has a link that stops reminders from that company. We keep that choice while the company has an account.
      </p>
      <h2>Service providers (subprocessors)</h2>
      <p>These providers process data on our behalf, under their own terms. Some may process or store data outside Canada.</p>
      <ul>
        {PROVIDERS.map(([name, use]) => (
          <li key={name}>
            <strong className="text-white">{name}</strong> — {use}
          </li>
        ))}
      </ul>
      <h2>AI features</h2>
      <p>
        AI runs only when you invoke it. An AI Assistant question, the recent conversation, and the results of any record, pricing or calculator lookups it
        makes in your own company data are sent to Google Gemini, or to Groq if Gemini is unavailable. Voice notes and scope documents you submit for
        estimate drafting are sent to Google Gemini. Some assistant questions — records, pricing and calculator lookups — are answered directly by the
        application without sending anything to an AI provider. Do not paste information into an AI feature that you would not send to those providers.
      </p>
      <h2>Free calculators</h2>
      <p>
        The public calculators work without an account. Your browser keeps the last quote you built, the first page you saw and any campaign tags in the link you followed, for up to 90 days, so a trial can start from that quote. The quote is sent to us only if you ask for an emailed breakdown or create an account.
      </p>
      <p>
        If you ask for a breakdown by email we keep your address, the calculator you used, your province, those campaign tags and whether you agreed to marketing email, with the time and the wording you saw. We email you again only if you ticked that box. Every message has an unsubscribe link.
      </p>
      <p>
        We count visits to the public pages and use of the calculators and the demo: which page or calculator, the trade and province chosen, the campaign tags and the site that linked to us. The count uses a random number that lasts until you close the tab. It has no cookie, name, email address or IP address in it, and it is skipped when your browser sends a Do Not Track or Global Privacy Control signal.
      </p>
      <p>
        When you create a company we keep with it how you reached us: the campaign tags in the first and last links you followed, the site that linked to us, the first page you saw and when, and your answer to &quot;How did you hear about us?&quot; if you give one. If your browser sends a Do Not Track or Global Privacy Control signal, we keep only your answer.
      </p>
      <p>
        If you apply to the founding group we keep your name, company, email address, trade, province and what you wrote, and use them to answer the application.
      </p>
      <h2>Retention configured in the application</h2>
      <p>The following automated cleanup periods are defined in the application:</p>
      <ul>
        <li>Invitations nobody accepted: 30 days after they expire.</li>
        <li>Payment event records from Stripe: 90 days.</li>
        <li>Alerts that have been resolved: 90 days after they are resolved.</li>
        <li>Records of which digest emails were sent: 90 days.</li>
        <li>Daily AI Assistant usage counts and automation run logs: 13 months.</li>
        <li>Automation event logs: 24 months.</li>
      </ul>
      <h2>Your records</h2>
      <p>
        Your company owns the records it enters. You can export them from the application, and you can ask us to correct or delete personal information by
        writing to the address below. Closing an account deletes its company data through the account-closure flow in Settings.
      </p>
      <h2>Contact</h2>
      <p>
        For support or privacy questions, write to{' '}
        <a className="underline text-amber-300" href={`mailto:${supportEmail}`}>{supportEmail}</a>. Support is written and asynchronous — there are no
        sales or support calls.
      </p>
    </>
  );
}
