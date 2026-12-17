export interface FaqItem {
  q: string;
  a: string;
}

/** Questions and answers, with the same text as structured data. Only pass answers that are true and on the page. */
export default function Faq({ items }: { items: readonly FaqItem[] }) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((i) => ({ '@type': 'Question', name: i.q, acceptedAnswer: { '@type': 'Answer', text: i.a } })),
  };
  return (
    <section className="mt-14" data-testid="faq">
      <h2 className="text-2xl font-bold text-white">Common questions</h2>
      <dl className="mt-5 grid gap-x-10 gap-y-6 lg:grid-cols-2">
        {items.map((i) => (
          <div key={i.q}>
            <dt className="font-semibold text-white">{i.q}</dt>
            <dd className="mt-1 text-slate-300">{i.a}</dd>
          </div>
        ))}
      </dl>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />
    </section>
  );
}
