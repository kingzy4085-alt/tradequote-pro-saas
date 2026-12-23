import { NextResponse } from 'next/server';
import { checkHealth } from '@/lib/health';
import { serverErrorLogLine } from '@/lib/observability';

export const dynamic = 'force-dynamic';

// One degraded log line per cache window, however often the route is polled
let lastDegradedLogAt = 0;

/**
 * Uptime check. Honest, not just alive: 200 only when the app answers AND its backend answers,
 * 503 when the backend is unavailable or not configured (lib/health.ts). The body says which
 * half failed and nothing else — no addresses, keys or error detail for a public route.
 */
export async function GET() {
  const health = await checkHealth({
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
  if (health.status !== 'ok' && Date.now() - lastDegradedLogAt >= 15_000) {
    lastDegradedLogAt = Date.now();
    console.error(serverErrorLogLine('health_degraded', new Error('Backend health check failed'), { backend: health.checks.backend }));
  }
  return NextResponse.json(health, {
    status: health.status === 'ok' ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' },
  });
}
