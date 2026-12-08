export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12 space-y-6">
      <h1 className="text-3xl font-bold">Terms of Service</h1>
      <p className="text-sm opacity-80">Last updated: December 8, 2026</p>
      <p>
        By accessing or using ScopeIron (https://scopeiron.ca), operated by Ingzys Automation,
        you agree to these Terms of Service.
      </p>
      <h2 className="text-xl font-semibold">Accounts &amp; Responsibility</h2>
      <p>
        You are responsible for safeguarding account access and for verifying the accuracy of estimates,
        proposals, timecards, safety/LOTO records, and project numbers entered into the platform.
      </p>
      <h2 className="text-xl font-semibold">Subscriptions &amp; Billing</h2>
      <p>
        Paid plans bill on a recurring monthly basis ($299 CAD / month following any trial period)
        through Stripe unless canceled before the renewal date via billing settings or the Customer Portal.
      </p>
      <h2 className="text-xl font-semibold">Limitation of Liability</h2>
      <p>
        ScopeIron is provided on an "as is" and "as available" basis without warranties. To the maximum
        extent permitted by law, Ingzys Automation is not liable for indirect or consequential damages.
      </p>
      <h2 className="text-xl font-semibold">Contact</h2>
      <p>
        Questions regarding these terms can be sent to support@scopeiron.ca.
      </p>
    </main>
  );
}
