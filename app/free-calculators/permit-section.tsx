import type { PermitFacts } from './cities';

const LINK = 'inline-flex min-h-[48px] items-center font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-200 lg:min-h-0';

/** The local permit facts on a city page, with their official source. Renders nothing when there are none. */
export function PermitSection({ cityName, permit }: { cityName: string; permit?: PermitFacts }) {
  if (!permit) return null;
  return (
    <section data-testid="permit-facts">
      <h2 className="text-2xl font-bold text-white">Permits in {cityName}</h2>
      <dl className="mt-3 space-y-3 text-slate-300">
        <div><dt className="font-semibold text-white">Who issues it</dt><dd>{permit.issuedBy}</dd></div>
        <div><dt className="font-semibold text-white">Fee, not included in the price</dt><dd>{permit.fee}</dd></div>
        <div><dt className="font-semibold text-white">Local rule</dt><dd>{permit.rule}</dd></div>
      </dl>
      <p className="mt-3 text-sm text-slate-400">
        {permit.ruleSourceUrl ? <>Official sources: <a href={permit.sourceUrl} rel="noopener" className={LINK}>the fee</a> and <a href={permit.ruleSourceUrl} rel="noopener" className={LINK}>the rule</a></> : <a href={permit.sourceUrl} rel="noopener" className={LINK}>Official source</a>}, checked {permit.checked}. Confirm with whoever issues it before you quote.
      </p>
    </section>
  );
}
