import { TESTIMONIALS, showable, type Testimonial } from '@/lib/testimonials';
import { H, WRAP } from './ui';

/** Real customers only. Renders nothing at all until lib/testimonials.ts has an entry with permission. */
export function Testimonials({ list = TESTIMONIALS }: { list?: readonly Testimonial[] }) {
  const shown = showable(list);
  if (shown.length === 0) return null;
  return (
    <section className={`${WRAP} py-16 sm:py-24`} data-testid="testimonials">
      <h2 className={`${H} text-4xl text-white sm:text-5xl`}>From contractors who use it</h2>
      <ul className="mt-8 grid gap-6 md:grid-cols-2">
        {shown.map((t) => (
          <li key={`${t.company}-${t.name}`}>
            <figure className="border-t border-slate-800 pt-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {t.logo && <img src={t.logo} alt={t.company} className="mb-4 h-10 w-auto" />}
              <blockquote className="text-lg text-slate-200">{t.quote}</blockquote>
              <figcaption className="mt-3 text-sm text-slate-400"><span className="font-semibold text-white">{t.name}</span>, {t.company}, {t.place}</figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </section>
  );
}
