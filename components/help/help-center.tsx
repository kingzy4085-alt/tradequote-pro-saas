'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { IfNavLink } from '@/components/nav-links';
import {
  HELP_ARTICLES,
  HELP_CATEGORIES,
  PUBLIC_SUPPORT_EMAIL,
  SUPPORT_MESSAGE_TEMPLATE,
  searchHelp,
  type HelpCategory,
} from '@/lib/help-content';

/**
 * Searchable help articles, shared by the public /support page ('public') and the in-app
 * How to Use page ('app'). Links are filtered by audience so nobody is sent to a page that
 * bounces them to sign-in or signup. Articles are native <details> so they work with a
 * keyboard, on a phone, and before hydration.
 */
export function HelpCenter({ variant }: { variant: 'public' | 'app' }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<HelpCategory | 'All'>('All');

  const results = useMemo(() => {
    const found = searchHelp(query);
    return category === 'All' ? found : found.filter((a) => a.category === category);
  }, [query, category]);

  const searching = query.trim().length > 0 || category !== 'All';
  const mailto = `mailto:${PUBLIC_SUPPORT_EMAIL}?subject=${encodeURIComponent('Scope Iron Pro support')}&body=${encodeURIComponent(SUPPORT_MESSAGE_TEMPLATE)}`;

  return (
    <div>
      <div role="search">
        <label htmlFor={`help-search-${variant}`} className="block text-sm font-semibold text-white">
          Search help
        </label>
        <input
          id={`help-search-${variant}`}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Try: proposal link, holdback, can't sign in…"
          autoComplete="off"
          className="mt-2 min-h-[48px] w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-base text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/40"
        />
      </div>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter help by topic">
        {(['All', ...HELP_CATEGORIES] as const).map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={category === c}
            onClick={() => setCategory(c)}
            className={`min-h-[48px] rounded-full border px-4 py-2 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-400/60 ${
              category === c
                ? 'border-amber-400 bg-amber-400 text-slate-950'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <p aria-live="polite" className="mt-4 text-sm text-slate-400">
        {results.length === HELP_ARTICLES.length && !searching
          ? `${results.length} answers. Open one, or search.`
          : `${results.length} ${results.length === 1 ? 'answer' : 'answers'} found.`}
      </p>

      {results.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <p className="font-bold text-white">No answer matches that yet.</p>
          <p className="mt-2 text-slate-300">
            Try fewer words, or email{' '}
            <a href={mailto} className="font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-200">
              {PUBLIC_SUPPORT_EMAIL}
            </a>{' '}
            with the page you were on and what you pressed.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setCategory('All');
            }}
            className="mt-4 min-h-[48px] rounded-xl border border-slate-700 px-4 py-2 font-semibold text-white hover:border-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
          >
            Show every answer
          </button>
        </div>
      ) : (
        <div className="mt-2 border-b border-slate-800">
          {results.map((article) => {
            const links = (article.links ?? []).filter((l) => l.audience === 'both' || l.audience === variant);
            return (
              <details key={article.id} id={`help-${article.id}`} className="group scroll-mt-24 border-t border-slate-800">
                <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-4 py-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 [&::-webkit-details-marker]:hidden">
                  <span>
                    <span className="block text-xs font-semibold uppercase tracking-wider text-amber-400">{article.category}</span>
                    <span className="mt-1 block text-lg font-bold text-white">{article.question}</span>
                  </span>
                  <span aria-hidden className="flex-none text-2xl leading-none text-amber-400 transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <div className="max-w-3xl space-y-3 pb-6 text-slate-300">
                  {article.answer.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                  {links.length > 0 && (
                    <p className="flex flex-wrap gap-x-5 gap-y-2 pt-1">
                      {links.map((link) =>
                        // Signed-in app pages go through the menu guard, so a role that cannot open
                        // Estimates/Billing/etc. is never linked to a page that answers "not found".
                        // Public pages (calculators, legal) are open to everyone and link plainly.
                        link.audience === 'app' ? (
                          <IfNavLink
                            key={link.href + link.label}
                            href={link.href}
                            className="inline-flex min-h-[48px] items-center font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-200"
                          >
                            {link.label} →
                          </IfNavLink>
                        ) : (
                          <Link
                            key={link.href + link.label}
                            href={link.href}
                            className="inline-flex min-h-[48px] items-center font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-200"
                          >
                            {link.label} →
                          </Link>
                        ),
                      )}
                    </p>
                  )}
                </div>
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
