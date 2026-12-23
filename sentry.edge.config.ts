import * as Sentry from '@sentry/nextjs';
import { sentrySharedOptions } from './lib/observability';

// Edge runtime errors only. No DSN set = Sentry stays off, the app runs as before.
// Same scrubbing as the other runtimes (lib/observability.ts): no PII, no secrets.
Sentry.init({
  dsn: process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: Boolean(process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN),
  release: process.env.VERCEL_GIT_COMMIT_SHA || undefined,
  ...sentrySharedOptions(process.env.VERCEL_ENV || process.env.NODE_ENV),
});
