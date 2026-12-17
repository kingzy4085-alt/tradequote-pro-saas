import { env } from '@/lib/env';

export const metadata = { title: 'Privacy policy · Scope Iron Pro' };

export default function PrivacyPage() {
  const supportEmail = env.supportEmail();

  return (
    <>
      <h1>Privacy policy</h1>
      <p>Last updated: December 17, 2026</p>
      <p>
        Ingzys Automation, Moose Jaw, Saskatchewan, runs Scope Iron Pro. This page says what we hold, who helps us run the service, where it is kept and how to have it removed. The <a className="underline text-amber-300" href="/legal/terms">terms of service</a> cover the rest.
      </p>
      <h2>What we hold</h2>
      <p>
        The application handles account details and information entered by a company, including estimates, proposals, project and employee records, timecards, safety records, uploaded files and company logos.
      </p>
      <h2>Service providers</h2>
      <p>These companies process information for us, each for the job named here:</p>
      <ul>
        <li>Supabase: sign-in, database and file storage.</li>
        <li>Vercel: runs the website and the app. Cloudflare passes traffic to it.</li>
        <li>Brevo: sends email.</li>
        <li>Stripe: subscription payments. Card numbers go to Stripe and are never stored by us.</li>
        <li>Google Gemini and Groq: the AI tools. Text, voice or files reach them only when someone in your company uses an AI tool.</li>
      </ul>
      <h2>Where it is kept</h2>
      <p>
        The database, the stored files and the app servers are in the eastern United States. The other companies above may process information in other countries. While it is outside Canada, it is subject to the laws of the country it is in.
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
        Company records are protected by company-scoped access controls and role permissions. The application uses submitted information to provide its features, including AI processing when a user invokes an AI feature.
      </p>
      <p>
        We do not sell your information. Ask us at the address below to see, correct or remove what we hold about you. If a contractor holds your information in their Scope Iron Pro account, ask that contractor first, because the records are theirs.
      </p>
      <h2>How long we keep it</h2>
      <p>
        Company records stay until the company removes them or the owner closes the account under Settings, Account. Closing the account deletes the company and its records, and the owner can download everything first. These records are cleared automatically:
      </p>
      <ul>
        <li>Invitations nobody accepted: 30 days after they expire.</li>
        <li>Payment event records from Stripe: 90 days.</li>
        <li>Alerts that have been resolved: 90 days after they are resolved.</li>
        <li>Records of which digest emails were sent: 90 days.</li>
        <li>Daily AI Assistant usage counts and automation run logs: 13 months.</li>
        <li>Automation event logs: 24 months.</li>
      </ul>
      <h2>Contact</h2>
      <p>
        Privacy and support: {supportEmail ? <a className="underline text-amber-300" href={`mailto:${supportEmail}`}>{supportEmail}</a> : <>use the address in the <a className="underline text-amber-300" href="/legal/terms">terms of service</a></>}. Ingzys Automation, Moose Jaw, Saskatchewan, Canada.
      </p>
    </>
  );
}
