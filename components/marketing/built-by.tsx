import { H, WRAP } from './ui';

/** Who built it. Only what the founder has said about himself: no years, customers, licence numbers or invented figures. */
export const FOUNDER: { name: string; role: string; company: string; phone: string } = {
  name: 'Kyle Ingalls',
  role: 'Journeyman electrician and founder',
  company: 'Ingzys Automation',
  /** Shown in the footer once the founder has given one. Leave empty to hide it. */
  phone: '',
};

/** The founder's own line, used as the headline of this section and near the top of the homepage. */
export const FOUNDER_LINE =
  'Built by a journeyman electrician who has worked across every sector the trade has to offer, from industrial shutdowns and power stations to hospitals, airports and commercial builds, where every job still runs into the same wall: the paperwork.';

const WALLS = [
  ['Lockout', 'LOTO permits on a clipboard that nobody can find when the shift changes.'],
  ['Time', 'Timecards written up in the truck at the end of the week, from memory.'],
  ['Extras', 'Extra work done on a handshake, then argued about at billing.'],
  ['Compliance', 'WCB reports, sub clearances and tickets chased after the fact.'],
] as const;

export function BuiltBy() {
  return (
    <section className="border-b border-slate-800 bg-slate-900/40" data-testid="built-by">
      <div className={`${WRAP} grid gap-10 py-16 sm:py-24 lg:grid-cols-[1.1fr_1fr] lg:gap-16`}>
        <div>
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-amber-400">Built on the tools, not in an office</p>
          <h2 className={`${H} mt-3 text-3xl text-white sm:text-[2.6rem]`}>{FOUNDER_LINE}</h2>
          <figure className="mt-8 max-w-xl border-l-4 border-amber-500 pl-5">
            <div className="space-y-3 text-lg leading-relaxed text-slate-200">
              <p>
                I&apos;ve worked industrial and commercial electrical across Saskatchewan and Western Canada: shutdowns, capital projects, LOTO on live plants and WCB paperwork on every site.
              </p>
              <p>The work was never the problem. The paper was. Scope Iron Pro is the app I wanted on those jobs, so the paperwork gets done on the job instead of after it.</p>
            </div>
            <figcaption className="mt-4 text-sm text-slate-300">
              <span className="font-semibold text-white">{FOUNDER.name}</span>, {FOUNDER.role}, {FOUNDER.company}
            </figcaption>
          </figure>
        </div>
        <dl className="self-center border-b border-slate-800">
          {WALLS.map(([t, d]) => (
            <div key={t} className="grid gap-1 border-t border-slate-800 py-5 sm:grid-cols-[8rem_1fr] sm:gap-6">
              <dt className="font-bold text-amber-300">{t}</dt>
              <dd className="text-slate-200">{d}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
