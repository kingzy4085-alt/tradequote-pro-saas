import Link from 'next/link';
import { COSTBOOK_AS_OF } from '@/lib/costbook';
import CaptureAttribution from './capture-attribution';
import { FOUNDER } from './built-by';
import { Logo } from './site-header';
import './marketing.css';
import { WRAP } from './ui';
import { env } from '@/lib/env';
import { TrialCta } from './trial-cta';

const link = 'inline-flex items-center min-h-[48px] lg:min-h-0 text-sm text-slate-300 hover:text-white';

export function SiteFooter() {
  const supportEmail = env.supportEmail();
  return (
    <footer className="border-t border-slate-800 bg-slate-950">
      <div className={`${WRAP} py-12 grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]`}>
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm text-slate-300">Estimates, signed proposals, billing and job costing for Canadian contractors.</p>
          <div className="mt-5 max-w-xs rounded-xl border border-slate-700 bg-slate-900 p-4" data-testid="founder-contact">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">Written support, no sales calls</p>
            <p className="mt-1 font-semibold text-white">{FOUNDER.name}</p>
            <p className="text-sm text-slate-300">{FOUNDER.role}, {FOUNDER.company}</p>
            {supportEmail && <a href={`mailto:${supportEmail}`} className="mt-1 inline-flex min-h-[48px] lg:min-h-0 items-center font-semibold text-amber-300 hover:text-amber-200">{supportEmail}</a>}
            <Link href="/support" className="mt-1 block text-sm text-slate-200 underline underline-offset-4 hover:text-white">Support and updates</Link>
          </div>
        </div>
        <nav aria-label="Product" className="flex flex-col">
          <p className="text-sm font-semibold text-white mb-1">Product</p>
          <Link href="/demo" className={link}>Live demo</Link>
          <Link href="/electrical" className={link}>For electrical contractors</Link>
          <Link href="/plumbing" className={link}>For plumbing contractors</Link>
          <Link href="/hvac" className={link}>For HVAC contractors</Link>
          <Link href="/general-carpenter" className={link}>For general carpenter contractors</Link>
          <Link href="/free-calculators" className={link}>Free calculators</Link>
          <Link href="/tools" className={link}>All sizing calculators</Link>
          <Link href="/pricing" className={link}>Pricing</Link>
        </nav>
        <nav aria-label="Company" className="flex flex-col">
          <p className="text-sm font-semibold text-white mb-1">Company</p>
          <Link href="/about" className={link}>About</Link>
          <Link href="/support" className={link}>Support and updates</Link>
          <Link href="/login" className={link}>Sign in</Link>
          <TrialCta placement="footer" className={link}>Start free trial</TrialCta>
        </nav>
        <nav aria-label="Legal" className="flex flex-col">
          <p className="text-sm font-semibold text-white mb-1">Legal</p>
          <Link href="/legal/privacy" className={link}>Privacy policy</Link>
          <Link href="/legal/terms" className={link}>Terms of service</Link>
        </nav>
      </div>
      <div className={`${WRAP} border-t border-slate-800/70 py-6 text-xs text-slate-300 space-y-1`}>
        <p>Reference prices on this site are dated baselines (cost book {COSTBOOK_AS_OF}). Confirm every price with your supplier before you quote. Sales tax and labour rates are starting points you can edit.</p>
        <p>Scope Iron Pro. Prices in Canadian dollars.</p>
      </div>
    </footer>
  );
}

export function SiteShell({ children }: { children: React.ReactNode }) {
  return (
    <div className={"min-h-screen bg-slate-950 text-slate-100"}>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-amber-500 focus:px-4 focus:py-3 focus:font-bold focus:text-slate-950">Skip to main content</a>
      <CaptureAttribution />
      {children}
    </div>
  );
}
