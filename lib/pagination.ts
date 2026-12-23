export const PAGE_SIZE = 50;
export const DEFAULT_LIMIT = 100;
export const MAX_LIMIT = 200;
const MAX_OFFSET = 1_000_000;
/** How many projects or clients a picker lists. A record linked past this still shows its link. */
export const LINK_OPTION_LIMIT = 1000;

/**
 * One paging value: plain decimal only (no hex, exponents, or Infinity),
 * fractional part dropped, then clamped. Junk falls back instead of
 * becoming a number the database has to reject.
 */
function pageValue(raw: string | null, fallback: number, min: number, max: number): number {
  if (raw === null || !/^-?\d{1,12}(\.\d{1,6})?$/.test(raw.trim())) return fallback;
  const n = Math.trunc(Number(raw.trim()));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

/** Reads `limit` and `offset` from a list request, clamped to safe values. limit=0 means "not asked", so the default. */
export function parsePage(params: URLSearchParams): { limit: number; offset: number } {
  const asked = pageValue(params.get('limit'), DEFAULT_LIMIT, 1, MAX_LIMIT);
  const limit = params.get('limit')?.trim() === '0' ? DEFAULT_LIMIT : asked;
  const offset = pageValue(params.get('offset'), 0, 0, MAX_OFFSET);
  return { limit, offset };
}

/** Adds a later page. A record created meanwhile shifts rows down, so drop any seen twice. */
export function mergePages<T extends { id: string }>(loaded: T[], page: T[]): T[] {
  const seen = new Set(loaded.map((r) => r.id));
  return [...loaded, ...page.filter((r) => !seen.has(r.id))];
}
