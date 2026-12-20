import Link from 'next/link';
import { Check } from 'lucide-react';
import { ButtonLink, Panel } from '@/components/ui';
import { checklistIsFinished, firstWinSteps, type Progress } from '@/lib/first-win';

/** One job from quote to paid. Goes away once a job has been billed and costed. */
export default function FirstWin({ progress, canInvite }: { progress: Progress; canInvite: boolean }) {
  const { done } = progress;
  if (checklistIsFinished(done)) return null;
  const steps = firstWinSteps(progress.estimateId);
  const next = steps.find((s) => !done.has(s.id));
  return (
    <Panel title="Take one job from quote to paid" description={`${done.size} of ${steps.length} done`} className="mb-8">
      <ol className="divide-y divide-slate-800">
        {steps.map((s, i) => {
          const isDone = done.has(s.id);
          const isNext = s === next;
          return (
            <li key={s.id} aria-current={isNext ? 'step' : undefined} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-sm font-bold ${isDone ? 'border-emerald-500/50 text-emerald-300' : isNext ? 'border-amber-500 text-amber-400' : 'border-slate-700 text-slate-400'}`}>
                {isDone ? <Check className="h-4 w-4" aria-label="Done" /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className={`font-semibold ${isDone ? 'text-slate-400' : 'text-white'}`}>{s.title}</p>
                {!isDone && <p className="text-sm text-slate-300">{s.how}</p>}
              </div>
              {isNext ? (
                <ButtonLink href={s.href}>{s.action}</ButtonLink>
              ) : (
                !isDone && (
                  <Link href={s.href} className="inline-flex min-h-[44px] items-center text-sm font-semibold text-amber-400 hover:underline">
                    {s.action}
                  </Link>
                )
              )}
            </li>
          );
        })}
      </ol>
      {progress.sampleOnly && (
        <p className="mt-4 rounded-xl border border-slate-700 bg-slate-950 p-4 text-sm text-slate-300">
          The estimate waiting for you is a labelled <span className="font-semibold text-white">Sample:</span> job for your trade — change
          anything on it, or delete it once your own job is priced. Already have a client list?{' '}
          <Link href="/crm/import" className="font-semibold text-amber-400 hover:underline">
            Import your clients from a CSV
          </Link>{' '}
          and every row is checked before anything is saved.
        </p>
      )}
      {progress.signed && !progress.crew && canInvite && (
        <p className="mt-4 rounded-xl border border-slate-700 bg-slate-950 p-4 text-sm text-slate-300">
          You have a signed job. Now bring in whoever runs it:{' '}
          <Link href="/settings/team" className="font-semibold text-amber-400 hover:underline">
            invite your crew
          </Link>{' '}
          and their approved hours go straight to the job&apos;s cost. No charge per person.
        </p>
      )}
    </Panel>
  );
}
