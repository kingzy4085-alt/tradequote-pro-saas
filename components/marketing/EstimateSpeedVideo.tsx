'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { H, WRAP } from './ui';

// Seconds into public/scopeiron-walkthrough-30s.mp4, with what each part shows. Change both together.
const CHAPTERS = [
  { at: 0, title: 'Choose the job', text: 'An EV charger install is picked from the job list.' },
  { at: 4, title: 'Size it', text: 'The cable run is set. The parts list and quantities follow.' },
  { at: 8, title: 'Prices and labour', text: 'The region is switched to Alberta. The labour rate and sales tax change with it.' },
  { at: 11, title: 'Priced estimate', text: 'Markup is moved and the total follows.' },
  { at: 16, title: 'Client signs', text: 'The client reads the proposal and accepts it.' },
  { at: 20, title: 'Progress invoice', text: 'A 40% draw is billed with the holdback and tax worked out.' },
  { at: 23, title: 'Payment recorded', text: 'The balance clears and the job starts tracking against its budget.' },
] as const;

const clock = (s: number) => `0:${String(s).padStart(2, '0')}`;

/** The silent, captioned walkthrough. If it can't play, the poster, the chapters and the live demo tell the same story. */
export function EstimateSpeedVideo() {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const jump = (at: number) => {
    const v = video.current;
    if (!v) return;
    v.currentTime = at + 0.1;
    v.play().catch(() => setFailed(true));
  };
  return (
    <section id="estimate-video" className="scroll-mt-20 overflow-x-clip border-b border-slate-800">
      <div className={`${WRAP} py-14 sm:py-20`}>
        <h2 className={`${H} max-w-3xl text-4xl text-white sm:text-5xl`}>One job, from price to payment, in 30 seconds.</h2>
        <p className="mt-4 max-w-2xl text-slate-300">No sound and no talking head. The job and client are samples; the math is the same estimator you get in the trial.</p>
        <div className="mt-8 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-slate-700 bg-slate-950">
            {failed ? (
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/scopeiron-walkthrough-poster.jpg" alt="A priced EV charger estimate with its parts, markup, tax and total" width={1280} height={720} className="block aspect-video h-auto max-h-[80svh] w-full max-w-full object-contain" />
                <p className="p-4 text-slate-200">The video can&apos;t play here. <Link href="/demo" className="font-semibold text-amber-300 underline">Click through the same job in the live demo</Link>.</p>
              </div>
            ) : (
              <video ref={video} width={1280} height={720} className="block aspect-video h-auto max-h-[80svh] w-full max-w-full bg-slate-950 object-contain" controls muted playsInline preload="metadata" poster="/scopeiron-walkthrough-poster.jpg" aria-label="Silent walkthrough of one job from price to payment" onError={() => setFailed(true)}>
                <source src="/scopeiron-walkthrough-30s.mp4" type="video/mp4" onError={() => setFailed(true)} />
              </video>
            )}
          </div>
          <ol className="grid min-w-0 content-start gap-1 sm:grid-cols-2 lg:grid-cols-1">
            {CHAPTERS.map((c) => (
              <li key={c.at}>
                <button type="button" onClick={() => jump(c.at)} disabled={failed} className="flex min-h-[48px] w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-slate-900 disabled:hover:bg-transparent">
                  <span className="tabular-nums text-sm font-semibold text-amber-300">{clock(c.at)}</span>
                  <span className="font-semibold text-slate-100">{c.title}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
        <details className="mt-4 text-slate-300">
          <summary className="inline-flex min-h-[48px] cursor-pointer items-center font-semibold text-slate-200 hover:text-white">Read what the video shows</summary>
          <ol className="mt-2 max-w-2xl list-decimal space-y-1 pl-5">
            {CHAPTERS.map((c) => <li key={c.at}><span className="font-semibold text-slate-100">{c.title}.</span> {c.text}</li>)}
          </ol>
        </details>
      </div>
    </section>
  );
}
