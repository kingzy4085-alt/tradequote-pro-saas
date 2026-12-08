export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12 space-y-6">
      <h1 className="text-3xl font-bold">Privacy Policy</h1>
      <p className="text-sm opacity-80">Last updated: December 8, 2026</p>
      <p>
        ScopeIron (https://scopeiron.ca), operated by Ingzys Automation, respects your privacy.
        We collect account details, trade operations data (such as estimates, proposals, timecards,
        safety records, and job costing), and billing details required to run and support the service.
      </p>
      <h2 className="text-xl font-semibold">How Information Is Used</h2>
      <p>
        We use your information to deliver ScopeIron, process subscriptions through Stripe, provide
        support, and maintain security and reliability. We do not sell personal data.
      </p>
      <h2 className="text-xl font-semibold">Third-Party Processors</h2>
      <p>
        Payments and billing management are handled through Stripe. Application hosting, authentication,
        and database storage are provided by our infrastructure providers under standard security controls.
      </p>
      <h2 className="text-xl font-semibold">Contact</h2>
      <p>
        For privacy questions or requests, contact support@scopeiron.ca.
      </p>
    </main>
  );
}
