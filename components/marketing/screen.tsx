/** A real screenshot of the app, from a sample company with sample jobs. Files are in public/screens. */
export function Screen({ src, alt, width, height, phone = false, small, caption, priority = false }: { src: string; alt: string; width: number; height: number; phone?: boolean; caption?: string; /** A phone-width version, so the text stays readable on a small screen. */ small?: string; /** The first picture on the page: load it straight away instead of lazily. */ priority?: boolean }) {
  return (
    <figure className={phone ? 'mx-auto max-w-[19rem]' : ''}>
      <picture>
        {small && <source media="(max-width: 639px)" srcSet={small} />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} width={width} height={height} loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined} decoding="async" className={`h-auto w-full border border-slate-700 shadow-xl shadow-black/40 ${phone ? 'rounded-[1.75rem]' : 'rounded-2xl'}`} />
      </picture>
      <figcaption className="mt-3 text-xs text-slate-300">{caption ?? 'Screenshot of the app with a sample company and a sample job.'}</figcaption>
    </figure>
  );
}

export const SCREENS = {
  estimate: { src: '/screens/estimate.webp', small: '/screens/estimate-phone.webp', width: 1496, height: 1265, alt: 'An estimate for a 200 A service upgrade with labour rate, markup, tax and a line for each part', caption: 'Estimate with parts, labour, markup and provincial tax. Sample company.' },
  signed: { src: '/screens/signed-proposal-phone.webp', width: 780, height: 1335, alt: 'A signed proposal on a phone: the total with tax, and a note that the client accepted it', caption: 'Client signs the proposal on their phone. Sample job.' },
  timecards: { src: '/screens/timecards-phone.webp', width: 780, height: 1140, alt: 'The timecards screen on a phone, with regular hours, overtime and approved labour', caption: 'Timecards approved by the foreman, costed to the job. Sample crew.' },
  jobCost: { src: '/screens/job-costing.webp', small: '/screens/job-costing-phone.webp', width: 1440, height: 949, alt: 'Job costing for a 200 A service upgrade: budget, actual cost, billed and margin', caption: 'Budget against actual cost and margin while the job runs. Sample job.' },
} as const;
