import * as Sentry from '@sentry/nextjs';
import { sentrySharedOptions } from './lib/observability';

// Server errors only. No DSN set = Sentry stays off, the app runs as before.
// No default PII, and every event is scrubbed before it is sent (lib/observability.ts):
// request bodies, cookies, query strings and identity are dropped, secrets are redacted.
Sentry.init({
  dsn: process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: Boolean(process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN),
  release: process.env.VERCEL_GIT_COMMIT_SHA || undefined,
  ...sentrySharedOptions(process.env.VERCEL_ENV || process.env.NODE_ENV),
});
