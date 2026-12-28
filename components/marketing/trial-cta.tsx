'use client';

import Link from 'next/link';
import { track } from '@/lib/track';

/**
 * A "Start free trial" link that also counts the click (trial_cta_click, once per tab and placement).
 * `placement` says which button it was, as a short slug (`start-hero`, `start-final`, `home-hero`), so a
 * landing page's buttons can be compared. A click is not a signup: trial_started is the proof of a trial.
 */
export function TrialCta({ placement, href = '/signup', className, children, testId }: { placement: string; href?: string; className?: string; children: React.ReactNode; testId?: string }) {
  return (
    <Link href={href} className={className} data-testid={testId} onClick={() => track('trial_cta_click', { tool: placement })}>
      {children}
    </Link>
  );
}
