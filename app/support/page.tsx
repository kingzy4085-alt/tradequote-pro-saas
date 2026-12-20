import Link from 'next/link';
import { pageMeta } from '@/components/marketing/seo';
import { SiteFooter, SiteShell } from '@/components/marketing/site-footer';
import { SiteHeader } from '@/components/marketing/site-header';
import { TRUST } from '@/components/marketing/trust';
import { H, WRAP } from '@/components/marketing/ui';
import { SupportEmailLink } from '@/components/support-contact';
import { env } from '@/lib/env';

export const metadata = pageMeta({
  title: 'Support and updates',
  description: 'How to get help with Scope Iron Pro, what happens to your data, how signatures are recorded, how to cancel, and what changed recently.',
  path: '/support',
});

/** Newest first. Only what is live in the version this page ships with. */
const UPDATES: readonly { when: string; items: readonly string[] }[] = [
  {
    when: 'December 2026',
    items: [
      'Quote calculators for eight common jobs, plus markup, holdback, true hourly rate and progress billing, open to anyone with no login.',
      'A quote you build on the site opens as your first estimate when you start a trial.',
      'Share a proposal for signature in one step. Every price column now fits on a phone.',
    ],
  },
];

const inline = 'font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-200';

export default function SupportPage() {
  const email = env.supportEmail();
  return (
    <SiteShell>
      <SiteHeader />
      <main id="main-content" className={`${WRAP} max-w-4xl py-12 sm:py-16`}>
        <h1 className={`${H} text-5xl text-white sm:text-7xl`}>Support and updates</h1>
        <div className="mt-6 max-w-2xl space-y-4 text-lg text-slate-300">
          <p>Support is in writing. Say which page you were on and what you expected to happen, and add a screenshot if you can.</p>
          {email && <p className="flex flex-wrap items-center gap-x-2">Email <SupportEmailLink email={email} subject="Scope Iron Pro support" /></p>}
          <p>Already signed in? Open How to Use in the menu for a walk through each part of the app.</p>
        </div>

        <h2 className={`${H} mt-16 text-3xl text-white sm:text-4xl`}>Your records and your account</h2>
        <dl className="mt-6 border-b border-slate-800">
          {TRUST.filter((t) => t.id !== 'support').map((t) => (
            <div key={t.id} className="border-t border-slate-800 py-6">
              <dt className="text-lg font-bold text-white">{t.q}</dt>
              <dd className="mt-2 text-slate-300">{t.a}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-slate-300">See also the <Link href="/legal/privacy" className={inline}>privacy policy</Link> and <Link href="/legal/terms" className={inline}>terms</Link>.</p>

        <h2 id="updates" className={`${H} mt-16 scroll-mt-20 text-3xl text-white sm:text-4xl`}>What changed recently</h2>
        {UPDATES.map((u) => (
          <section key={u.when} className="mt-6">
            <h3 className="font-bold text-amber-300">{u.when}</h3>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-slate-300">{u.items.map((i) => <li key={i}>{i}</li>)}</ul>
          </section>
        ))}
      </main>
      <SiteFooter />
    </SiteShell>
  );
}
