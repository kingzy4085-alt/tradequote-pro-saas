/**
 * The Scope Iron Pro mark: a scope reticle over a power bolt on amber iron.
 * One shared logo for the app header, the marketing header, and document
 * watermarks, so the brand never drifts between surfaces.
 */
export function ScopeIronMark({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" role="img" aria-label="Scope Iron Pro logo" className={className}>
      <rect x="1.5" y="1.5" width="45" height="45" rx="11" fill="#f59e0b" />
      <rect x="1.5" y="1.5" width="45" height="45" rx="11" fill="none" stroke="#fbbf24" strokeWidth="1.5" />
      <path d="M1.5 34 L46.5 14 L46.5 35.5 Q46.5 46.5 35.5 46.5 L12.5 46.5 Q1.5 46.5 1.5 35.5 Z" fill="#d97706" opacity="0.45" />
      <circle cx="24" cy="24" r="11.5" fill="none" stroke="#0f172a" strokeWidth="3.4" />
      <path d="M24 6.5v6M24 35.5v6M6.5 24h6M35.5 24h6" stroke="#0f172a" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M26.6 15.5 L19.4 25.4 h4.4 L21.4 32.5 L28.6 22.6 h-4.4 Z" fill="#0f172a" />
    </svg>
  );
}

/** Mark + wordmark lockup used in headers. */
export function BrandLogo({ markClassName = 'h-10 w-10', tagline = false }: { markClassName?: string; tagline?: boolean }) {
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-2">
      <span className="shrink-0 drop-shadow-[0_4px_14px_rgba(245,158,11,0.35)]">
        <ScopeIronMark className={markClassName} />
      </span>
      <span className="min-w-0 leading-none">
        <span
          className="block truncate whitespace-nowrap text-[0.8rem] font-black uppercase tracking-[0.03em] text-white [word-spacing:0.06em] min-[400px]:text-[0.9rem] sm:text-[1.02rem] sm:tracking-[0.05em]"
          data-testid="wordmark"
        >
          Scope Iron <span className="text-amber-400">Pro</span>
        </span>
        {tagline && (
          <span className="mt-1 block truncate text-[9px] font-bold uppercase tracking-[0.22em] text-slate-400">
            Contractor ops
          </span>
        )}
      </span>
    </span>
  );
}
