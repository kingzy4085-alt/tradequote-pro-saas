import { H, WRAP } from './ui';

const REASONS = [
  ['Quoting', 'Material lists, small parts, labour hours, markup and provincial tax worked out together, so the price isn’t a late-night guess.'],
  ['Billing', 'Progress draws with the holdback and tax already calculated, and overdue invoices flagged every day.'],
  ['Job tracking', 'Hours and costs land against the budget while the job is running, not months after it ends.'],
] as const;

/** Who made it and why. Keep this to what the owner has said about himself: no names, years, licences or customers. */
export function BuiltBy() {
  return (
    <section className="border-b border-slate-800 bg-slate-900/40" data-testid="built-by">
      <div className={`${WRAP} grid gap-10 py-16 sm:py-24 lg:grid-cols-2 lg:gap-16`}>
        <div>
          <h2 className={`${H} text-4xl text-white sm:text-6xl`}>Built by a tradesman who has had the same headaches.</h2>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-300">
            Scope Iron Pro was built by an electrician and carpenter who has personally stressed over quoting, billing and keeping track of jobs. He built it to make life easier for himself, and for other tradespeople.
          </p>
        </div>
        <dl className="self-center border-b border-slate-800">
          {REASONS.map(([t, d]) => (
            <div key={t} className="grid gap-1 border-t border-slate-800 py-5 sm:grid-cols-[8rem_1fr] sm:gap-6">
              <dt className="font-bold text-amber-300">{t}</dt>
              <dd className="text-slate-300">{d}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
