import * as Sentry from '@sentry/nextjs';
import { sentrySharedOptions } from './lib/observability';

// Browser errors only. No DSN set = Sentry stays off, the app runs as before.
// No session replay, no default PII, and every event is scrubbed before it is sent
// (lib/observability.ts): no emails, tokens, portal links or record ids leave the browser.
Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN),
  release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || undefined,
  denyUrls: [/chrome-extension:/i, /moz-extension:/i, /safari-web-extension:/i],
  ...sentrySharedOptions(process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.NODE_ENV),
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
