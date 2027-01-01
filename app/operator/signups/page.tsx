// For whoever runs Scope Iron, not for contractors: which channel each trial came from. Everyone else gets the
// not-found page (lib/operator.ts). No page title here on purpose: it would still show on that page.
import Link from 'next/link';
import { Alert, Badge, ButtonLink, Button, Input, Label, PageHeader, Panel } from '@/components/ui';
import { formatDateOnly, formatDateTime } from '@/lib/format';
import { requireOperatorPage } from '@/lib/operator';
import { reginaDayStart } from '@/lib/outreach-report';
import { readSignups, type ChannelCount, type Signup, type SignupReport } from '@/lib/signup-report';
import { basisLabel, channelLabel, CHANNELS } from '@/lib/signup-source';
import { isCalendarDate } from '@/lib/validation';
import MarkTest from './mark-test';

export const dynamic = 'force-dynamic';

const DAY = 86_400_000;
const PRESETS = [7, 30, 90, 365];
const LATEST = 50;

type Params = Record<'days' | 'from' | 'to' | 'tests', string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';
const reginaDay = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Regina', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);

/** Saskatchewan days, both included. Anything that isn't a range is the last 30 days. */
function rangeFrom(params: Partial<Params>, now: Date): { from: string; to: string; days: number | null; bad: boolean } {
  const [from, to] = [one(params.from), one(params.to)];
  if (isCalendarDate(from) && isCalendarDate(to) && from <= to) return { from, to, days: null, bad: false };
  const days = PRESETS.find((d) => String(d) === one(params.days)) ?? 30;
  return { from: reginaDay(new Date(now.getTime() - (days - 1) * DAY)), to: reginaDay(now), days, bad: Boolean(from || to) };
}

function Counts({ row }: { row: Omit<ChannelCount, 'channel'> }) {
  const cells: [string, number][] = [
    ['Trials', row.trials],
    ['Estimate', row.estimate],
    ['Proposal', row.proposal],
    ['Subscribed', row.subscribed],
  ];
  return (
    <dl className="mt-2 grid grid-cols-4 gap-2">
      {cells.map(([label, n]) => (
        <div key={label} className="flex flex-col-reverse">
          <dt className="text-xs text-slate-300">{label}</dt>
          <dd className={`text-xl font-bold ${n ? 'text-white' : 'text-slate-500'}`}>{n}</dd>
        </div>
      ))}
    </dl>
  );
}

function SignupCard({ signup: s, canMark }: { signup: Signup; canMark: boolean }) {
  const basis = basisLabel(s.from);
  const steps = [s.estimate && 'Made an estimate', s.proposal && 'Sent a proposal', s.subscribed && 'Subscribed'].filter(Boolean);
  return (
    <li className="py-5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <p className="font-semibold text-white break-words min-w-0">{s.company}</p>
        <p className="text-sm text-slate-300">
          {formatDateTime(s.created_at, 'SK')} · {s.province}
        </p>
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-300">
        <strong className="text-amber-400">{channelLabel(s.from)}</strong>
        {basis && <span>{basis}</span>}
        {s.is_test && <Badge>Our test</Badge>}
      </p>
      <dl className="mt-2 space-y-1 text-sm text-slate-300 [&_dt]:inline [&_dt]:text-slate-400 [&_dd]:inline [&_dd]:break-words">
        <div>
          <dt>Last link: </dt>
          <dd>{s.last_link ?? 'none'}</dd>
        </div>
        <div>
          <dt>Their answer: </dt>
          <dd>
            {s.answer ?? 'none'}
            {s.from.differs && <strong className="text-amber-400"> (differs)</strong>}
          </dd>
        </div>
        <div>
          <dt>So far: </dt>
          <dd>{steps.length ? steps.join(', ') : 'nothing yet'}</dd>
        </div>
      </dl>
      {canMark && (
        <div className="mt-3">
          <MarkTest companyId={s.id} company={s.company} isTest={s.is_test} />
        </div>
      )}
    </li>
  );
}

export default async function SignupsPage({ searchParams }: { searchParams: Promise<Partial<Params>> }) {
  const admin = await requireOperatorPage();
  const params = await searchParams;
  const now = new Date();
  const { from, to, days, bad } = rangeFrom(params, now);
  const withTests = one(params.tests) === '1';

  let report: SignupReport | null = null;
  try {
    report = await readSignups(admin, { since: reginaDayStart(from).toISOString(), until: new Date(reginaDayStart(to).getTime() + DAY).toISOString() }, now);
  } catch (err) {
    console.error('The signups page could not be read', err);
  }
  const listed = report?.signups.filter((s) => withTests || !s.is_test) ?? [];
  const here = (tests: boolean) => `/operator/signups?${days ? `days=${days}` : `from=${from}&to=${to}`}${tests ? '&tests=1' : ''}`;

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 px-4 py-6 sm:p-8">
      <div className="max-w-3xl mx-auto">
        <PageHeader title="Signups" subtitle={`Where each trial came from. ${formatDateOnly(from)} to ${formatDateOnly(to)}.`} back={{ href: '/settings/account', label: 'My Account' }} />
        <div className="space-y-6">
          <nav aria-label="Date range" className="flex flex-wrap gap-2">
            {PRESETS.map((d) => (
              <ButtonLink key={d} href={`/operator/signups?days=${d}`} variant={d === days ? 'primary' : 'secondary'} size="sm">
                {d === 365 ? '1 year' : `${d} days`}
              </ButtonLink>
            ))}
          </nav>
          <form key={`${from} ${to}`} className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_auto] items-end gap-3">
            <div className="min-w-0">
              <Label htmlFor="from">From</Label>
              <Input id="from" name="from" type="date" required defaultValue={from} />
            </div>
            <div className="min-w-0">
              <Label htmlFor="to">To</Label>
              <Input id="to" name="to" type="date" required defaultValue={to} />
            </div>
            <Button type="submit" variant="secondary" className="col-span-2 sm:col-span-1">
              Show these dates
            </Button>
          </form>

          {bad && <Alert tone="info">Those dates are not a range. Showing the last 30 days.</Alert>}
          {!report && <Alert>The signups could not be read. Try again in a moment.</Alert>}
          {report?.table_missing && (
            <Alert tone="info">The database update for this page is still to be applied. Until it is, answers and tests are not kept, and channels come from the signup link only.</Alert>
          )}

          {report && (
            <>
              <Panel title="By channel">
                {report.total.trials === 0 ? (
                  <p className="text-sm text-slate-300">No trials in these dates.</p>
                ) : (
                  <ul className="divide-y divide-slate-800">
                    {report.channels.map((row) => (
                      <li key={row.channel} className="py-4 first:pt-0">
                        <h3 className="text-base font-semibold text-amber-400">{CHANNELS[row.channel]}</h3>
                        <Counts row={row} />
                      </li>
                    ))}
                    <li className="py-4 last:pb-0">
                      <h3 className="text-base font-semibold text-white">All channels</h3>
                      <Counts row={report.total} />
                    </li>
                  </ul>
                )}
                <p className="mt-4 text-sm text-slate-400">
                  Their first visit decides the channel: its link, or the site they came from. Their own answer is used only when neither says. The sample estimate doesn&apos;t count as an estimate. A company that closed its account is no longer here.
                </p>
              </Panel>

              <Panel title={listed.length > LATEST ? `Latest ${LATEST} of ${listed.length} signups` : 'Latest signups'}>
                {listed.length === 0 ? (
                  <p className="text-sm text-slate-300">None to show.</p>
                ) : (
                  <ul className="divide-y divide-slate-800">
                    {listed.slice(0, LATEST).map((s) => (
                      <SignupCard key={s.id} signup={s} canMark={!report.table_missing} />
                    ))}
                  </ul>
                )}
                {report.tests > 0 && (
                  <p className="mt-4 text-sm text-slate-300">
                    {report.tests === 1 ? '1 of our own tests is' : `${report.tests} of our own tests are`} left out of the counts.{' '}
                    <Link href={here(!withTests)} className="min-h-[48px] lg:min-h-0 inline-flex items-center text-amber-400 hover:underline">
                      {withTests ? 'Hide tests' : 'Show tests'}
                    </Link>
                  </p>
                )}
              </Panel>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
