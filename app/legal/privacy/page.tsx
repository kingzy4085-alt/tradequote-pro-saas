import { env } from '@/lib/env';

export const metadata = { title: 'Privacy information · Scope Iron Pro' };

export default function PrivacyPage() {
  const supportEmail = env.supportEmail();

  return (
    <>
      <h1>Privacy information</h1>
      <p className="text-amber-300 text-sm">
        Preliminary notice, not a completed privacy policy. The service operator&apos;s legal identity, data-processing locations and customer terms still need confirmation and review before customer data is accepted.
      </p>
      <p>
        The application handles account details and information entered by a company, including estimates, proposals, project and employee records, timecards, safety records, uploaded files and company logos.
      </p>
      <h2>Service providers</h2>
      <p>
        The application uses Supabase for authentication, database and file storage; Brevo for email; Stripe for subscription billing; Google Gemini for voice and scope extraction; and Groq for the AI Assistant. The repository does not establish where each provider processes or stores data. Confirm provider terms and locations before launch.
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
        If you apply to the founding group we keep your name, company, email address, trade, province and what you wrote, and use them to answer the application.
      </p>
      <h2>Access and use</h2>
      <p>
        Company records are protected by company-scoped access controls and role permissions. The application uses submitted information to provide its features, including AI processing when a user invokes an AI feature. Do not treat this preliminary notice as a complete description of all processing or as a substitute for reviewed customer terms.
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
      <h2>Contact</h2>
      {supportEmail ? (
        <p>For support, contact <a className="underline text-amber-300" href={`mailto:${supportEmail}`}>{supportEmail}</a>. The service operator must confirm and publish a privacy contact and legal business details before launch.</p>
      ) : (
        <p>A support and privacy contact has not been configured. The service operator must publish a verified contact and legal business details before launch.</p>
      )}
    </>
  );
}
