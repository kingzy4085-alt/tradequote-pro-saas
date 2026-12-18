import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { PageHeader, Panel } from '@/components/ui';
import { companyToday } from '@/lib/alerts';
import { addDays } from '@/lib/calendar';
import { getPageContext } from '@/lib/context';
import { detailHref } from '@/lib/detail-pages';
import { formatValue } from '@/lib/format';
import { getModule } from '@/lib/modules';
import { provinceName } from '@/lib/provinces';
import { hasRank } from '@/lib/roles';
import { SERIOUS_INJURY_NOTE, WCB_CHECKED, reportDueBy, wcbReporting } from '@/lib/wcb-reporting';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'WCB & Compliance · Scope Iron Pro' };

/** How far ahead an expiry date counts as coming up. */
const WINDOW_DAYS = 30;
/** Incidents older than this drop off the report list. */
const INCIDENT_DAYS = 30;
const REPORTABLE = ['Medical Aid', 'Lost Time'];

type Row = Record<string, unknown> & { id: string; title: string; status: string };

const href = (slug: string, id: string) => detailHref(slug, id) ?? `/${slug}?q=${encodeURIComponent(id)}`;
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

function Tone({ tone, children }: { tone: 'bad' | 'warn' | 'good'; children: React.ReactNode }) {
  const cls = tone === 'bad' ? 'border-red-500/40 bg-red-500/10 text-red-200' : tone === 'warn' ? 'border-amber-500/40 bg-amber-500/10 text-amber-200' : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200';
  return <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{children}</span>;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border border-dashed border-slate-700 px-4 py-6 text-center text-sm text-slate-400">{children}</p>;
}

/** One place for the paperwork a board, an owner or an auditor asks for: injury reports, sub clearances and worker tickets. */
export default async function CompliancePage() {
  const result = await getPageContext();
  if (result.status === 'signed-out') redirect('/login');
  if (result.status !== 'ok') redirect('/onboarding');
  const { ctx } = result;
  const canSee = (slug: string) => hasRank(ctx.role, getModule(slug)!.read);
  if (!canSee('sub-compliance')) notFound();

  const province = ctx.company.province;
  const guide = wcbReporting(province);
  const today = companyToday(province);
  const soon = addDays(today, WINDOW_DAYS);
  const since = addDays(today, -INCIDENT_DAYS);

  const [incidentResult, subResult, staffResult] = await Promise.all([
    ctx.supabase.from('safety_logs').select('id, title, status, incident_type, incident_date, created_at').in('incident_type', REPORTABLE).order('created_at', { ascending: false }).limit(100),
    ctx.supabase.from('sub_compliance').select('id, title, status, wcb_clearance_expiry, liability_expiry').limit(500),
    canSee('employees') ? ctx.supabase.from('employees').select('id, title, status, trade, ticket_expiry').eq('status', 'Active').limit(500) : Promise.resolve({ data: null, error: null }),
  ]);
  if (incidentResult.error || subResult.error || staffResult.error) throw new Error('Could not load compliance records');

  const incidents = ((incidentResult.data ?? []) as Row[])
    .map((r) => {
      const learned = day(r.incident_date) ?? day(r.created_at) ?? today;
      return { ...r, learned, due: reportDueBy(learned, guide) } as Row & { learned: string; due: string | null };
    })
    .filter((r) => r.learned >= since || r.status !== 'Resolved');

  const subs = ((subResult.data ?? []) as Row[])
    .map((r) => ({ ...r, wcb: day(r.wcb_clearance_expiry), liability: day(r.liability_expiry) }))
    .filter((r) => !r.wcb || !r.liability || r.wcb <= soon || r.liability <= soon)
    .sort((a, b) => (a.wcb ?? '0000').localeCompare(b.wcb ?? '0000'));
  const subTotal = (subResult.data ?? []).length;

  const staff = staffResult.data
    ? ((staffResult.data as Row[]).map((r) => ({ ...r, ticket: day(r.ticket_expiry) })).filter((r) => r.ticket && r.ticket <= soon).sort((a, b) => a.ticket!.localeCompare(b.ticket!)))
    : null;

  const late = incidents.filter((r) => r.due && r.due < today).length;
  const expired = subs.filter((r) => (r.wcb && r.wcb < today) || (r.liability && r.liability < today)).length;

  return (
    <>
      <PageHeader title="WCB & Compliance" subtitle={`Injury reporting, sub clearances and worker tickets for ${provinceName(province)}.`} back={{ href: '/', label: 'Back to Command Center' }} />

      <div className="grid gap-3 sm:grid-cols-3 mb-6" data-testid="compliance-summary">
        {[
          { label: 'Injuries to report', value: incidents.length, tone: late ? 'bad' : incidents.length ? 'warn' : 'good', note: late ? `${late} past the board's deadline` : 'Medical aid and lost time, last 30 days' },
          { label: 'Subs needing paperwork', value: subs.length, tone: expired ? 'bad' : subs.length ? 'warn' : 'good', note: expired ? `${expired} expired` : `of ${subTotal} on file` },
          { label: 'Tickets expiring', value: staff ? staff.length : '—', tone: staff?.length ? 'warn' : 'good', note: staff ? `in the next ${WINDOW_DAYS} days` : 'Owners and admins only' },
        ].map((c) => (
          <div key={c.label} className={`rounded-2xl border p-4 ${c.tone === 'bad' ? 'border-red-500/40 bg-red-500/5' : c.tone === 'warn' ? 'border-amber-500/40 bg-amber-500/5' : 'border-slate-800 bg-slate-900'}`}>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{c.label}</p>
            <p className="mt-1 text-3xl font-black text-white">{c.value}</p>
            <p className="text-xs text-slate-400">{c.note}</p>
          </div>
        ))}
      </div>

      <Panel title={`Reporting an injury in ${provinceName(province)}`} description={`${guide.board} · checked ${formatValue('date', WCB_CHECKED)}`}>
        <dl className="grid gap-3 sm:grid-cols-2 text-sm" data-testid="wcb-guide">
          <div>
            <dt className="text-xs uppercase tracking-wider text-slate-500">Employer&apos;s report</dt>
            <dd className="text-slate-100">{guide.form}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-slate-500">Deadline</dt>
            <dd className="text-slate-100">{guide.deadline}</dd>
          </div>
        </dl>
        {guide.note && <p className="mt-3 text-sm text-amber-200">{guide.note}</p>}
        <p className="mt-3 text-sm text-slate-400">{SERIOUS_INJURY_NOTE}</p>
        <p className="mt-3 text-sm">
          <a href={guide.source} target="_blank" rel="noopener noreferrer" className="font-semibold text-amber-400 hover:underline">
            {guide.board}: how to report, and the current form ↗
          </a>
        </p>
      </Panel>

      <Panel title="Injuries to report" description={`Due dates count from the incident date. ${guide.businessDays ? 'Weekends are skipped but holidays are not, so file early around a holiday.' : ''}`}>
        {incidents.length === 0 ? (
          <Empty>No medical aid or lost time injuries in the last {INCIDENT_DAYS} days.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="incident-table">
              <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
                <tr><th className="py-2 pr-3">Incident</th><th className="py-2 pr-3">Type</th><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Report by</th><th className="py-2">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {incidents.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3"><Link href={href('safety-logs', r.id)} className="font-semibold text-white hover:text-amber-300">{r.title}</Link></td>
                    <td className="py-2 pr-3 text-slate-300">{String(r.incident_type)}</td>
                    <td className="py-2 pr-3 text-slate-300">{formatValue('date', r.learned)}</td>
                    <td className="py-2 pr-3">{r.due ? <Tone tone={r.due < today ? 'bad' : 'warn'}>{r.due < today ? `Was due ${formatValue('date', r.due)}` : formatValue('date', r.due)}</Tone> : <span className="text-slate-400">See {guide.board}</span>}</td>
                    <td className="py-2 text-slate-300">{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-slate-500">The app does not file with the board. Record the claim number in the incident&apos;s notes once you have filed.</p>
      </Panel>

      <Panel title="Subcontractor clearances" description={`Missing dates, or WCB clearance or liability insurance expiring in the next ${WINDOW_DAYS} days.`}>
        {subs.length === 0 ? (
          <Empty>{subTotal ? 'Every sub on file has current WCB clearance and insurance.' : <>No subs on file yet. <Link href="/sub-compliance?new=1" className="text-amber-400 hover:underline">Add one</Link>.</>}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="sub-table">
              <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
                <tr><th className="py-2 pr-3">Subcontractor</th><th className="py-2 pr-3">WCB clearance</th><th className="py-2">Liability insurance</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {subs.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3"><Link href={href('sub-compliance', r.id)} className="font-semibold text-white hover:text-amber-300">{r.title}</Link></td>
                    {[r.wcb, r.liability].map((d, i) => (
                      <td key={i} className="py-2 pr-3">{!d ? <Tone tone="bad">No date on file</Tone> : <Tone tone={d < today ? 'bad' : d <= soon ? 'warn' : 'good'}>{d < today ? `Expired ${formatValue('date', d)}` : formatValue('date', d)}</Tone>}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-slate-500">Get a fresh clearance letter from {guide.board} before paying a sub: in most provinces an unregistered sub&apos;s premiums can fall to the contractor who hired them.</p>
      </Panel>

      {staff && (
        <Panel title="Worker tickets" description={`Active workers whose tickets expire in the next ${WINDOW_DAYS} days.`}>
          {staff.length === 0 ? (
            <Empty>No tickets expire in the next {WINDOW_DAYS} days.</Empty>
          ) : (
            <ul className="divide-y divide-slate-800" data-testid="ticket-list">
              {staff.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <Link href={href('employees', r.id)} className="font-semibold text-white hover:text-amber-300">{r.title}</Link>
                  <Tone tone={r.ticket! < today ? 'bad' : 'warn'}>{r.ticket! < today ? `Expired ${formatValue('date', r.ticket)}` : formatValue('date', r.ticket)}</Tone>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </>
  );
}
