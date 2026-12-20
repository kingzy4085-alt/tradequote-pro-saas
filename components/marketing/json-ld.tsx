/** Facts for search engines. Only what the page itself says: no ratings or reviews until real ones exist. */
import { env } from '@/lib/env';

/** Breadcrumb structured data for a public page. Paths are site-relative; the site base comes from env. */
export function BreadcrumbJsonLd({ items }: { items: { name: string; path: string }[] }) {
  const site = env.siteUrl();
  return (
    <JsonLd
      data={{
        '@type': 'BreadcrumbList',
        itemListElement: items.map((item, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: item.name,
          item: `${site}${item.path === '/' ? '' : item.path}`,
        })),
      }}
    />
  );
}

export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c') }} />;
}
