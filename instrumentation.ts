import * as Sentry from '@sentry/nextjs';
import { scrubUrl, serverErrorLogLine } from './lib/observability';

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./sentry.server.config');
  }
  if (process.env.NEXT_RUNTIME === 'edge') {
    await import('./sentry.edge.config');
  }
}

/**
 * A server request failed. Sentry gets it (scrubbed by the config's beforeSend) and the server log
 * gets one structured, scrubbed line, so the failure is findable even with no DSN configured.
 * The path is scrubbed: a portal token or record id in it never reaches either place.
 */
export const onRequestError: typeof Sentry.captureRequestError = (error, request, context) => {
  try {
    console.error(serverErrorLogLine('request_error', error, {
      path: scrubUrl(request.path),
      method: request.method,
      route: context.routePath,
      router: context.routerKind,
    }));
  } catch {
    // Logging must never mask the original failure
  }
  return Sentry.captureRequestError(error, request, context);
};
