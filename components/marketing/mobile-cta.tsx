import Link from 'next/link';
import { BTN_GHOST, BTN_PRIMARY } from './ui';
import { TrialCta } from './trial-cta';

/**
 * The phone-only sticky conversion bar. The bottom padding never drops below
 * the device safe area, so the buttons clear the home indicator on notched
 * phones; the spacer after it keeps the footer reachable above the bar.
 */
export function MobileCta() {
  return (
    <>
      <div
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-700 bg-slate-950/95 px-4 pt-3 backdrop-blur sm:hidden"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        data-testid="mobile-cta"
      >
        <div className="flex gap-3">
          <TrialCta placement="mobile-bar" className={`${BTN_PRIMARY} flex-1 text-base`}>Start free trial</TrialCta>
          <Link href="/free-calculators" className={`${BTN_GHOST} flex-1 text-base`}>Price a job free</Link>
        </div>
      </div>
      <div className="h-20 sm:hidden" aria-hidden />
    </>
  );
}
