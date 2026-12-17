import { JsonLd } from './json-ld';

/** Questions that open one at a time, with the same text as structured data. Only true answers. */
export function FaqList({ items }: { items: readonly (readonly [q: string, a: string])[] }) {
  return (
    <div className="mt-10 max-w-3xl divide-y divide-slate-800 border-y border-slate-800">
      {items.map(([q, a]) => (
        <details key={q} className="group py-1">
          <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-4 py-3 font-semibold text-white [&::-webkit-details-marker]:hidden">
            {q}
            <span aria-hidden className="text-amber-400 transition-transform group-open:rotate-45">+</span>
          </summary>
          <p className="pb-4 text-slate-300">{a}</p>
        </details>
      ))}
      <JsonLd data={{ '@type': 'FAQPage', mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }} />
    </div>
  );
}
