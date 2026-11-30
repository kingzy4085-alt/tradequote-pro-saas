# Handover: Auth Recovery Tests (`tests/auth-recovery.test.ts`)

## Workspace & Context
- Repo path: `C:\Users\kylei\scopeiron-pro-reconcile`
- Run command: `npx vitest run tests/auth-recovery.test.ts`
- Current state: **6 passed, 4 failed** out of 10 tests in `tests/auth-recovery.test.ts`.
- Note on production browser errors: Read-only banner and blocked writes in production are enforced server-side via subscription gating (`ctx.canWrite`), not CORS.

## Failing Tests (4 of 10)
1. `password recovery with the default {{ .ConfirmationURL }} template (PKCE code) > works only in the browser that asked, because the code verifier is a cookie there`
  - Expected redirect `Location`: `https://app.test/update-password`
  - Received: `https://app.test/`
  - Call in test: `open('/auth/callback?next=/update-password&code=${code}', asked)`
2. `password recovery with the README token_hash template > keeps next as the stop after the password page, and never off-site`
  - Expected redirect `Location`: `https://app.test/update-password?next=%2Fonboarding`
  - Received: `https://app.test/update-password`
  - Call in test: `submit({ token_hash: auth.issue().hash, type: 'recovery', next: '/onboarding' }, new Map())`
3. `password recovery with the README token_hash template > the confirm page posts the link back without exposing it elsewhere`
  - Expected HTML to contain: `value="/onboarding"`
  - Rendered HTML had `<input type="hidden" name="token_hash" value="pkce_abc"/><input type="hidden" name="type" value="recovery"/>` with no hidden `next` input.
  - Call in test: `renderToStaticMarkup(createElement(ConfirmPage, { searchParams: { token_hash: 'pkce_abc', type: 'recovery', next: '/onboarding' } }))`
4. `other email links are unchanged > signup, invite and magic links still verify straight from the link`
  - Expected redirect `Location` for `type=email&next=/onboarding`: `https://app.test/onboarding`
  - Received: `https://app.test/`

## What Has Been Checked / Updated
- `app/(auth)/auth/callback/route.ts` and `app/(auth)/auth/confirm/page.tsx` already use `safeNext` from `@/lib/safe-redirect` and `destination(type, next)`.
- `lib/safe-redirect.ts` checks `startsWith('/')`, rejects `//`, control characters, and backslashes, and validates `new URL(next, PLACEHOLDER_ORIGIN).origin === PLACEHOLDER_ORIGIN`.
- Even after writing `route.ts` and `confirm/page.tsx`, the same 4 assertions failed identically—suggesting a test-harness/module-resolution/Next.js `searchParams` or Vitest environment behavior that needs direct inspection.

## Immediate Next Steps for Next Assistant
1. Inspect `tsconfig.json`, `vitest.config.*`, `package.json`, and `lib/supabase/server.ts` alongside `tests/auth-recovery.test.ts` (lines 1–233), `app/(auth)/auth/callback/route.ts`, `app/(auth)/auth/confirm/page.tsx`, and `lib/safe-redirect.ts`.
2. Determine why `next` is not reaching or surviving in those 4 test cases, apply the minimal fix, and re-run `npx vitest run tests/auth-recovery.test.ts` until all 10 tests pass.
