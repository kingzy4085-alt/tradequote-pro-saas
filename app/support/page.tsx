import Link from 'next/link';
import { HelpCenter } from '@/components/help/help-center';
import { JsonLd } from '@/components/marketing/json-ld';
import { pageMeta } from '@/components/marketing/seo';
import { SiteFooter, SiteShell } from '@/components/marketing/site-footer';
import { SiteHeader } from '@/components/marketing/site-header';
import { TRUST } from '@/components/marketing/trust';
import { H, WRAP } from '@/components/marketing/ui';
import { SupportEmailLink } from '@/components/support-contact';
import {
  ASYNC_EXPECTATIONS,
  GETTING_STARTED_PATH,
  HELP_ARTICLES,
  PUBLIC_SUPPORT_EMAIL,
  SUPPORT_MESSAGE_TEMPLATE,
} from '@/lib/help-content';
import { env } from '@/lib/env';

export const metadata = pageMeta({
  title: 'Support and help',
  description:
    'Searchable help for Scope Iron Pro: getting started from calculator to invoice, sign-in and proposal-link troubleshooting, holdback and tax explanations, and written support by email. No phone or demo calls.',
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
  // The public address is always shown: a support page with no way to reach support is a dead end.
  const email = env.supportEmail() ?? PUBLIC_SUPPORT_EMAIL;
  return (
    <SiteShell>
      <SiteHeader />
      <JsonLd
        data={{
          '@type': 'FAQPage',
          mainEntity: HELP_ARTICLES.map((a) => ({
            '@type': 'Question',
            name: a.question,
            acceptedAnswer: { '@type': 'Answer', text: a.answer.join(' ') },
          })),
        }}
      />
      <main id="main-content" className={`${WRAP} max-w-4xl py-12 sm:py-16`}>
        <h1 className={`${H} text-5xl text-white sm:text-7xl`}>Support and help</h1>
        <div className="mt-6 max-w-2xl space-y-4 text-lg text-slate-300">
          <p>
            Search the answers below first — most questions are already here. Still stuck? Email{' '}
            <SupportEmailLink email={email} subject="Scope Iron Pro support" body={SUPPORT_MESSAGE_TEMPLATE} /> and
            the message opens with the details we need already listed.
          </p>
          <p>Already signed in? Open How to Use in the menu for the same answers beside the app itself.</p>
        </div>

        <section aria-labelledby="async-support" className="mt-10 rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
          <h2 id="async-support" className="text-xl font-bold text-white">
            How support works here
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-slate-300">
            {ASYNC_EXPECTATIONS.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>

        <h2 className={`${H} mt-16 text-3xl text-white sm:text-4xl`}>From first price to first invoice</h2>
        <ol className="mt-6 space-y-4">
          {GETTING_STARTED_PATH.map((step, i) => (
            <li key={step.title} className="flex gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <span aria-hidden className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-amber-500 font-extrabold text-slate-950">
                {i + 1}
              </span>
              <div>
                <h3 className="font-bold text-white">{step.title}</h3>
                <p className="mt-1 text-slate-300">{step.text}</p>
                {step.audience !== 'app' && (
                  <Link href={step.href} className={`mt-2 inline-flex min-h-[48px] items-center ${inline}`}>
                    {step.title} →
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ol>

        <h2 id="answers" className={`${H} mt-16 scroll-mt-20 text-3xl text-white sm:text-4xl`}>
          Answers
        </h2>
        <div className="mt-6">
          <HelpCenter variant="public" />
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
        <p className="mt-4 text-slate-300">
          See also the <Link href="/legal/privacy" className={inline}>privacy policy</Link> and{' '}
          <Link href="/legal/terms" className={inline}>terms</Link>.
        </p>

        <h2 id="updates" className={`${H} mt-16 scroll-mt-20 text-3xl text-white sm:text-4xl`}>
          What changed recently
        </h2>
        {UPDATES.map((u) => (
          <section key={u.when} className="mt-6">
            <h3 className="font-bold text-amber-300">{u.when}</h3>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-slate-300">
              {u.items.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </section>
        ))}

        <section aria-labelledby="still-stuck" className="mt-16 rounded-2xl border border-amber-500/40 bg-slate-900/60 p-6">
          <h2 id="still-stuck" className="text-xl font-bold text-white">
            Still stuck?
          </h2>
          <p className="mt-2 text-slate-300">
            Email <SupportEmailLink email={email} subject="Scope Iron Pro support" body={SUPPORT_MESSAGE_TEMPLATE} />.
            Say which page you were on, what you pressed, and what you expected. Add a screenshot if you can, and
            include any error reference the screen showed.
          </p>
        </section>
      </main>
      <SiteFooter />
    </SiteShell>
  );
}
