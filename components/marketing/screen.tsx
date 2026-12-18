/** A real screenshot of the app, from a sample company with sample jobs. Files are in public/screens. */
export function Screen({ src, alt, width, height, phone = false, small }: { src: string; alt: string; width: number; height: number; phone?: boolean; /** A phone-width version, so the text stays readable on a small screen. */ small?: string }) {
  return (
    <figure className={phone ? 'mx-auto max-w-[19rem]' : ''}>
      <picture>
        {small && <source media="(max-width: 639px)" srcSet={small} />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} width={width} height={height} loading="lazy" decoding="async" className={`h-auto w-full border border-slate-700 shadow-xl shadow-black/40 ${phone ? 'rounded-[1.75rem]' : 'rounded-2xl'}`} />
      </picture>
      <figcaption className="mt-3 text-xs text-slate-300">Screenshot of the app with a sample company and a sample job.</figcaption>
    </figure>
  );
}

export const SCREENS = {
  estimate: { src: '/screens/estimate.webp', small: '/screens/estimate-phone.webp', width: 1496, height: 1265, alt: 'An estimate for a 200 A service upgrade with labour rate, markup, tax and a line for each part' },
  signed: { src: '/screens/signed-proposal-phone.webp', width: 780, height: 1335, alt: 'A signed proposal on a phone: the total with tax, and a note that the client accepted it' },
  timecards: { src: '/screens/timecards-phone.webp', width: 780, height: 1140, alt: 'The timecards screen on a phone, with regular hours, overtime and approved labour' },
  jobCost: { src: '/screens/job-costing.webp', small: '/screens/job-costing-phone.webp', width: 1440, height: 949, alt: 'Job costing for a 200 A service upgrade: budget, actual cost, billed and margin' },
} as const;
