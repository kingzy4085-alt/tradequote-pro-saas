import sentryConfig from '@sentry/nextjs/config';
import { salesTaxLive } from './lib/tax-numbers.mjs';

const { withSentryConfig } = sentryConfig;

/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  {
    key: 'Content-Security-Policy',
    value:
      "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https: wss:; media-src 'self' blob: https:; worker-src 'self' blob:; manifest-src 'self'; frame-src 'self' https:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
  },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(self), payment=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
];

const nextConfig = {
  // Fixed at build time, so the "+ tax" wording and the checkout always change in the same deploy (lib/plan.ts)
  env: { SALES_TAX_LIVE: salesTaxLive(process.env) ? 'true' : '' },
  poweredByHeader: false,
  // No next/image in this app, and middleware closes the optimizer endpoint (open advisories on Next 14)
  images: { unoptimized: true },
  // Load @anthropic-ai/sdk from node_modules instead of bundling/minifying it
  serverExternalPackages: ['@anthropic-ai/sdk'],
  // lib/outreach-email.ts reads these at run time
  outputFileTracingIncludes: { '/api/cron/*': ['./outreach/templates/*'], '/api/email/brevo-webhook': ['./outreach/templates/*'] },
  // Runs before middleware, so this address never reaches the sign-in check
  async redirects() {
    return [
      { source: '/calculators', destination: '/free-calculators', permanent: true },
      { source: '/calculators/:path*', destination: '/free-calculators', permanent: true },
      // The Command Center lives at /; old bookmarks and links still point at /dashboard
      { source: '/dashboard', destination: '/', permanent: false },
    ];
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

// Error reporting only: no auth token in the build, so no source-map upload.
// The DSN comes from NEXT_PUBLIC_SENTRY_DSN / SENTRY_DSN at run time; unset = Sentry off.
export default withSentryConfig(nextConfig, {
  org: 'ingzys',
  project: 'scope-iron-pro',
  silent: true,
  sourcemaps: { disable: true },
  webpack: { treeshake: { removeDebugLogging: true } },
});