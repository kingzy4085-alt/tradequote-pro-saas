// Guard for docs/audit-owner-ui.md: the audit log's owner read surface is spec-only
// until Kyle approves building it (and, separately, applying the CJ migration).
// This test pins what implementation must not drift from: rank-5 owner-only access
// with recorded views/refusals, own-company scoping with platform rows hidden, the
// 25 visible actions out of the exact 40-action taxonomy, filters with no free-text
// search, the 100-row cap, no export in v1, and no personal data rendered.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const doc = readFileSync(new URL('../docs/audit-owner-ui.md', import.meta.url), 'utf8');
const flat = doc.replace(/\s+/g, ' ');

// The actions that can carry a company_id and may appear in the owner UI.
// 40 taxonomy actions = 25 visible + 13 platform + 2 claim (hidden until CJ's
// wiring proves claim rows are company-scoped).
const VISIBLE_ACTIONS = [
  'company.closure_started',
  'company.closed',
  'company.closure_failed',
  'company.exported',
  'data.wipe_started',
  'data.wipe_completed',
  'data.wipe_failed',
  'data.wipe_refused',
  'demo.seed_started',
  'demo.seed_completed',
  'demo.seed_failed',
  'demo.seed_refused',
  'demo.reset_completed',
  'team.invite_created',
  'team.invite_accepted',
  'team.invite_revoked',
  'team.role_changed',
  'team.member_removed',
  'billing.subscription_started',
  'billing.plan_changed',
  'billing.subscription_cancelled',
  'billing.payment_failed',
  'billing.status_changed',
  'audit.viewed',
  'audit.access_refused',
];

const PLATFORM_ACTIONS = [
  'migration.applied',
  'migration.failed',
  'migration.refused',
  'outreach.seed_started',
  'outreach.seed_completed',
  'outreach.seed_failed',
  'outreach.seed_refused',
  'outreach.batch_started',
  'outreach.batch_completed',
  'outreach.batch_refused',
  'outreach.sending_enabled',
  'outreach.sending_disabled',
  'audit.purged',
];

const CLAIM_ACTIONS = ['claim.manual_released', 'claim.release_refused'];

const METADATA_ALLOWLIST = [
  'batch_size',
  'channel',
  'consent_basis',
  'count',
  'dry_run',
  'environment',
  'from_role',
  'from_status',
  'gate',
  'interval',
  'migration',
  'outcome',
  'plan',
  'provider',
  'seed_age_days',
  'template',
  'to_role',
  'to_status',
  'version',
];

// Existing settings/nav/role code inspected at acb856d. If one moves, the spec
// citation and this list move in the same change.
const CITED_PATHS = [
  'app/(app)/layout.tsx',
  'app/(app)/settings/company/page.tsx',
  'app/(app)/settings/team/page.tsx',
  'app/(app)/settings/billing/page.tsx',
  'app/(app)/settings/account/page.tsx',
  'app/(app)/settings/account/owner-tools.tsx',
  'app/(app)/alerts/page.tsx',
  'components/app-shell.tsx',
  'components/ui.tsx',
  'lib/roles.ts',
  'lib/context.ts',
  'lib/api.ts',
  'lib/supabase/server.ts',
  'lib/pagination.ts',
  'lib/provinces.ts',
  'lib/search.ts',
  'lib/modules.ts',
  'lib/company-export.ts',
  'app/api/account/export/route.ts',
];

describe('audit owner UI spec: scope and current state', () => {
  it('is spec only: exactly two files, nothing merged or applied', () => {
    expect(flat).toContain('spec only');
    expect(flat).toContain('exactly two files');
    expect(flat).toContain('No page, no nav item, no API route');
    expect(flat).toContain('Nothing here is merged or applied by this change');
    expect(flat).toContain('acb856d');
    expect(flat).toContain('6d8587f');
    expect(flat).toContain('nothing built, nothing live');
  });

  it('restates CJ decisions so it does not depend on the expired local branch', () => {
    expect(flat).toContain('Lane CJ');
    expect(flat).toContain('2a2ce32');
    expect(flat).toContain('approval expired, not assumed merged or pushed');
    expect(flat).toContain('Exactly 40 actions');
    expect(flat).toContain('exactly 19 allowlisted scalar metadata keys');
  });

  it('records that no audit UI, route, or table exists at the base commit', () => {
    expect(flat).toContain('no audit UI, route, or table');
    expect(doc).toContain('app/(app)/settings/audit/');
    expect(flat).toContain('not a module');
  });

  it('cites the inspected settings/nav/role code, and it exists in the repo', () => {
    for (const path of CITED_PATHS) {
      expect(doc, path).toContain(path);
      expect(existsSync(new URL(`../${path}`, import.meta.url)), path).toBe(true);
    }
    for (const symbol of [
      'hasRank(ctx.role, 4)',
      'OWNER_RANK = 5',
      'getPageContext()',
      'requireApi({ minRank })',
      'createSupabaseAdminClient()',
      'provinceTimeZone(ctx.company.province)',
      'MAX_LIMIT = 200',
      'MOBILE_TABS',
    ]) {
      expect(doc).toContain(symbol);
    }
  });
});

describe('audit owner UI spec: access model', () => {
  it('is owner-only at rank 5, stricter than Team/Billing rank 4', () => {
    expect(flat).toContain('rank 5 (`owner`)');
    expect(doc).toContain('hasRank(ctx.role, 5)');
    expect(flat).toContain("stricter than Team/Billing's rank 4");
    for (const role of ['admin', 'project_manager', 'foreman', 'electrician']) {
      expect(doc).toContain(role);
    }
    expect(flat).toContain('hidden, not disabled');
  });

  it('records views and refusals, and fails closed on the viewed insert', () => {
    expect(doc).toContain('audit.viewed');
    expect(doc).toContain('audit.access_refused');
    expect(doc).toContain("reason_code = 'insufficient_role'");
    expect(flat).toContain('`count` = rows shown');
    expect(flat).toContain('the rows are withheld');
    expect(flat).toContain('unrecorded viewing does not render');
    expect(flat).toContain('still refused');
    expect(flat).toContain('Gate refusals are events, not silence');
  });

  it('scopes to the server-side company and hides platform rows absolutely', () => {
    expect(doc).toContain('ctx.company.id');
    expect(flat).toContain('never read, never honoured');
    expect(flat).toContain('Platform rows (`company_id is null`) are never shown to company owners');
    expect(flat).toContain('no cross-company view for anyone in the app');
    expect(flat).toContain('no scalar exception');
    expect(flat).toContain('equality filter also excludes `company_id is null`');
  });

  it('does not gate reading on subscription state and never prefetches a view', () => {
    expect(flat).toContain('does not depend on subscription state');
    expect(flat).toContain('Do not gate on `ctx.canWrite`');
    expect(doc).toContain('prefetch: false');
    expect(flat).toContain('Prefetch must not fake a view');
    expect(doc).toContain('force-dynamic');
    expect(doc).toContain('Cache-Control: private, no-store');
  });

  it('keeps the reader service-role-only with no client grant or policy', () => {
    expect(doc).toContain('grant select, insert');
    expect(flat).toContain('no direct `authenticated` grant and no RLS select policy in v1');
    expect(flat).toContain('explicit column list');
    expect(flat).toContain('no raw PostgREST `or` strings');
  });
});

describe('audit owner UI spec: visible taxonomy', () => {
  it('pins the 25 visible filter actions exactly', () => {
    expect(VISIBLE_ACTIONS).toHaveLength(25);
    const section = doc.split('25 actions that can carry')[1].split('The 13 platform actions')[0];
    const actions = [...section.matchAll(/`([a-z]+\.[a-z_]+)`/g)].map((m) => m[1]);
    expect(actions).toEqual(VISIBLE_ACTIONS);
  });

  it('keeps the 13 platform actions out of the filter options', () => {
    expect(PLATFORM_ACTIONS).toHaveLength(13);
    const section = doc.split('The 13 platform actions')[1].split('are not filter options')[0];
    const actions = [...section.matchAll(/`([a-z]+\.[a-z_]+)`/g)].map((m) => m[1]);
    expect(actions).toEqual(PLATFORM_ACTIONS);
    for (const action of PLATFORM_ACTIONS) {
      expect(VISIBLE_ACTIONS).not.toContain(action);
    }
    expect(flat).toContain('advertise platform activity to company owners');
  });

  it('hides claim actions until company scoping is proven, completing the 40', () => {
    expect(VISIBLE_ACTIONS.length + PLATFORM_ACTIONS.length + CLAIM_ACTIONS.length).toBe(40);
    for (const action of CLAIM_ACTIONS) {
      expect(doc).toContain(action);
      expect(VISIBLE_ACTIONS).not.toContain(action);
    }
    expect(flat).toContain('stay hidden until the wiring proves they are company-scoped');
  });

  it('pins the 19-key metadata allowlist and scalar-only rendering', () => {
    expect(METADATA_ALLOWLIST).toHaveLength(19);
    for (const key of METADATA_ALLOWLIST) {
      expect(doc).toContain(`\`${key}\``);
    }
    expect(flat).toContain('only the 19 allowlisted keys with scalar string/number/boolean values pass');
    expect(flat).toContain('any other key, nested object, or array is dropped');
    for (const personal of ['email', 'name', 'phone', 'address', 'ip', 'token', 'secret', 'password']) {
      expect(METADATA_ALLOWLIST).not.toContain(personal);
    }
  });
});

describe('audit owner UI spec: no personal data', () => {
  it('bans the personal/secret categories in the log and the rendering', () => {
    for (const banned of [
      'no email addresses',
      'no names',
      'no phone numbers',
      'no IP addresses',
      'no passwords, tokens, API keys',
      'no payment card or bank details',
      'no message subjects or bodies',
      'no raw provider payloads',
      'no free-text notes field',
    ]) {
      expect(flat.toLowerCase()).toContain(banned.toLowerCase());
    }
    expect(flat).toContain('People are identified by uuid only');
  });

  it('does not resolve people at render time and truncates identifiers', () => {
    expect(flat).toContain('The UI does not resolve people');
    expect(flat).toContain('No join to `company_users`, no display name, no email');
    expect(flat).toContain('declines it for v1');
    expect(flat).toContain('first 8 characters');
    expect(flat).toContain('Full uuids are never rendered');
    expect(flat).toContain('`company_id` and `idempotency_key` are never selected for display');
    expect(flat).toContain('never as HTML, links, or images');
  });

  it('contains no email address itself', () => {
    expect(doc).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  });
});

describe('audit owner UI spec: filters and pagination', () => {
  it('has exactly action, result, and date filters — no free-text search', () => {
    expect(flat).toContain('Exactly three filters in v1 — action, result, date range');
    expect(flat).toContain('deliberately no free-text search');
    expect(flat).toContain('no searching by name, email, target id, or reason text');
    for (const result of ['started', 'succeeded', 'failed', 'refused', 'dry_run']) {
      expect(doc).toContain(`\`${result}\``);
    }
    expect(flat).toContain('never personal data');
  });

  it('validates filter values against allowlists before any query', () => {
    expect(flat).toContain('checked against allowlists server-side');
    expect(flat).toContain('treated as absent and never reaches the query');
    expect(flat).toContain('runs no query, and writes no `audit.viewed` row');
    expect(flat).toContain('whole days in the company province timezone');
    expect(doc).toContain('Clear filters');
  });

  it('caps page size at 100 and forbids reusing the 200-limit helper as-is', () => {
    expect(flat).toContain('hard cap 100 enforced on the server by clamping');
    expect(flat).toContain('must not be reused as-is');
    expect(flat).toContain('default 50');
    expect(flat).toContain('25 / 50 / 100');
    expect(flat).toContain('can never return more than 100 rows');
  });

  it('uses keyset pagination so appended viewed rows cannot shift pages', () => {
    expect(flat).toContain('Keyset (cursor) pagination, not offset');
    expect(doc).toContain('occurred_at');
    expect(flat).toContain('then `id` descending as the tiebreak');
    expect(flat).toContain('Fetch `limit + 1` rows');
    expect(flat).toContain('not counted in `audit.viewed`');
    expect(flat).toContain('tampered cursor falls back to the first page');
    expect(flat).toContain('No infinite scroll');
  });
});

describe('audit owner UI spec: export, states, retention', () => {
  it('offers no export of any kind in v1 and keeps audit out of company export', () => {
    expect(flat).toContain('No CSV, JSON, PDF, print button, copy-all, or download of any kind');
    expect(flat).toContain('no bulk export in v1');
    expect(flat).toContain('must not gain `audit_log` as a source in v1');
    expect(flat).toContain('A future export is a separate spec and approval');
    expect(flat).toContain('does not pretend otherwise');
  });

  it('states when logging began and never reads as nothing happened', () => {
    expect(flat).toContain('Backfill: none');
    expect(flat).toContain('not recorded yet');
    expect(flat).toContain('Never "nothing has happened"');
    expect(doc).toContain('AUDIT_LOGGING_BEGAN_AT');
    expect(flat).toContain('No events match these filters');
    expect(flat).toContain('`count = 0`');
  });

  it('pins retention floors and offers no edit/delete/purge control', () => {
    expect(flat).toContain('at least 24 months');
    expect(flat).toContain('at least 7 years');
    expect(flat).toContain('no ad-hoc delete, ever');
    expect(flat).toContain('single exception to append-only');
    expect(flat).toContain('no delete, edit, or purge control');
  });

  it('sequences the UI after the approved apply and wiring', () => {
    expect(doc).toContain('20261220200000');
    expect(doc).toContain('20261220210000');
    expect(flat).toContain('ships with or after the table exists in production, never before');
    expect(flat).toContain("Kyle's separate by-name-and-timestamp approval");
    expect(flat).toContain('Never reuse or renumber an already-applied migration');
  });
});

describe('audit owner UI spec: accessibility, mobile, proof', () => {
  it('builds from house primitives with labelled controls and real table semantics', () => {
    for (const primitive of ['PageHeader', 'Panel', 'Label', 'Select', 'Input', 'Button', 'Alert', 'FieldError']) {
      expect(doc).toContain(primitive);
    }
    expect(flat).toContain('One `h1`');
    expect(flat).toContain('`fieldset` with a `legend`');
    expect(doc).toContain('aria-describedby');
    expect(doc).toContain('scope="col"');
    expect(flat).toContain('never colour alone');
    expect(flat).toContain('no duplicated DOM');
  });

  it('works on phones: 390px, 48px targets, keyboard, 200% zoom', () => {
    expect(doc).toContain('390px');
    expect(flat).toContain('no page-level horizontal scrolling');
    expect(flat).toContain('48px');
    expect(flat).toContain('keyboard alone');
    expect(flat).toContain('200% zoom');
    expect(flat).toContain('WCAG AA');
    expect(flat).toContain('Not in the phone bottom bar');
  });

  it('requires role-matrix, scoping, no-PII, and signed-in production proof', () => {
    expect(flat).toContain('Role matrix');
    expect(flat).toContain('neither owner sees the other');
    expect(flat).toContain('platform rows (`company_id is null`) appear for nobody');
    expect(flat).toContain('rendered HTML for a seeded log matches no email-address pattern');
    expect(flat).toContain('signed-in owner on scopeiron.ca');
    expect(flat).toContain('Preview success is a pre-merge check, never final proof');
    expect(flat).toContain('Affected tests only');
  });
});
