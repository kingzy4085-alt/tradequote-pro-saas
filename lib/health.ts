// The health check behind GET /api/health. It answers honestly: the app process responding is
// only half of "up", so it also asks the backend (Supabase Auth, which sits in front of the same
// database every page needs) whether it answers. It never says where the backend is, what key it
// used, or why it failed — only ok, unavailable, or not configured.
//
// The answer is cached briefly per server instance. An uptime monitor polling every few seconds
// (or anyone else hammering this public route) must not turn into the same rate of backend calls.

export type BackendState = 'ok' | 'unavailable' | 'not_configured';

export interface HealthResult {
  status: 'ok' | 'degraded';
  checks: { app: 'ok'; backend: BackendState };
}

export interface HealthDeps {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  fetchFn?: typeof fetch;
  now?: number;
  timeoutMs?: number;
}

export const HEALTH_CACHE_MS = 15_000;
export const HEALTH_TIMEOUT_MS = 2_500;

let cached: { at: number; result: HealthResult } | null = null;
let inFlight: Promise<HealthResult> | null = null;

/** For tests. */
export function resetHealthCache(): void {
  cached = null;
  inFlight = null;
}

function degraded(backend: BackendState): HealthResult {
  return { status: 'degraded', checks: { app: 'ok', backend } };
}

/** The backend origin, only when it is a plausible Supabase address. Anything else is not called. */
function backendOrigin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const local = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

async function probe(deps: HealthDeps): Promise<HealthResult> {
  const origin = backendOrigin(deps.supabaseUrl);
  if (!origin || !deps.supabaseAnonKey) return degraded('not_configured');
  const fetchFn = deps.fetchFn ?? fetch;
  try {
    const res = await fetchFn(`${origin}/auth/v1/health`, {
      headers: { apikey: deps.supabaseAnonKey },
      cache: 'no-store',
      signal: AbortSignal.timeout(deps.timeoutMs ?? HEALTH_TIMEOUT_MS),
    });
    // Drain nothing and report nothing about the answer beyond whether it was a success
    return res.ok ? { status: 'ok', checks: { app: 'ok', backend: 'ok' } } : degraded('unavailable');
  } catch {
    return degraded('unavailable');
  }
}

/**
 * The current health, from the short cache when it is fresh. Concurrent callers share one probe.
 * A degraded answer is cached too, so a backend outage is not met with a probe per poll.
 */
export async function checkHealth(deps: HealthDeps = {}): Promise<HealthResult> {
  const now = deps.now ?? Date.now();
  if (cached && now - cached.at < HEALTH_CACHE_MS) return cached.result;
  if (!inFlight) {
    inFlight = probe(deps).then((result) => {
      cached = { at: deps.now ?? Date.now(), result };
      inFlight = null;
      return result;
    });
  }
  return inFlight;
}
