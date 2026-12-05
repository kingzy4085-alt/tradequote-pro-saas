import { env } from '@/lib/env';

export const metadata = { title: 'Privacy information · ScopeIron Pro' };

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
        The application uses Supabase for authentication, database and file storage; Stripe for subscription billing; Anthropic for estimate drafting; Google Gemini for voice and scope extraction; and Groq for the AI Assistant. The repository does not establish where each provider processes or stores data. Confirm provider terms and locations before launch.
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
