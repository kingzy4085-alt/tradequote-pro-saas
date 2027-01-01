// Lane AL guards: pin supabase/config.toml to what the app assumes, and pin the
// migration RLS coverage found by the static audit in
// docs/supabase-config-audit.md. Static text scan only — no database connection.
// If a change here fails, update the audit doc in the same PR and say why.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const config = readFileSync(join(root, 'supabase/config.toml'), 'utf8');
const migrationsDir = join(root, 'supabase/migrations');
const migrationFiles = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
const sql = migrationFiles
  .map((f) => readFileSync(join(migrationsDir, f), 'utf8'))
  .join('\n')
  .toLowerCase();

/** Value of `key = ...` inside one [section] of config.toml (first match). */
function configValue(section: string, key: string): string {
  const lines = config.split('\n');
  let inSection = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[')) inSection = trimmed === `[${section}]`;
    else if (inSection && trimmed.startsWith(`${key} `) || (inSection && trimmed.startsWith(`${key}=`))) {
      return trimmed.slice(trimmed.indexOf('=') + 1).trim();
    }
  }
  throw new Error(`config.toml: ${key} not found in [${section}]`);
}

function createdTables(): Set<string> {
  const tables = new Set<string>();
  for (const m of sql.matchAll(/create table (?:if not exists )?(?:public\.)?"?([a-z0-9_]+)"?/g)) {
    tables.add(m[1]);
  }
  return tables;
}

function rlsTables(): Set<string> {
  const tables = new Set<string>();
  for (const m of sql.matchAll(
    /alter table (?:if exists )?(?:only )?(?:public\.)?"?([a-z0-9_]+)"?[^;]*enable row level security/g,
  )) {
    tables.add(m[1]);
  }
  return tables;
}

function policyTables(): Set<string> {
  const tables = new Set<string>();
  for (const m of sql.matchAll(
    /create policy\s+"?[^"\s]+"?\s+on\s+(?:public\.)"?([a-z0-9_]+)"?/g,
  )) {
    tables.add(m[1]);
  }
  return tables;
}

// RLS on, deliberately no policy: reachable only via service_role (which
// bypasses RLS) or security-definer functions. See audit doc section 2.
const SERVICE_ROLE_ONLY = [
  'ai_usage_refunds',
  'automation_events',
  'automation_rules',
  'automation_runs',
  'company_counters',
  'company_signup_sources',
  'digest_sends',
  'email_unsubscribes',
  'growth_events',
  'leads',
  'operator_alert_claims',
  'outreach_email_events',
  'outreach_leads',
  'outreach_send_log',
  'outreach_settings',
  'outreach_suppressions',
  'proposal_reminder_opt_outs',
  'rate_limits',
  'regional_vendor_price_runs',
  'regional_vendor_prices',
  'stripe_events',
  'trial_emails',
].sort();

describe('supabase config.toml matches app auth assumptions', () => {
  it('password minimum is 10, as signup/update-password copy promises', () => {
    expect(configValue('auth', 'minimum_password_length')).toBe('10');
  });

  it('email confirmations are on, as signup copy and login handling assume', () => {
    expect(configValue('auth.email', 'enable_confirmations')).toBe('true');
    expect(configValue('auth.email', 'double_confirm_changes')).toBe('true');
  });

  it('secure password change stays off until the app has a reauth flow', () => {
    expect(configValue('auth.email', 'secure_password_change')).toBe('false');
  });

  it('redirect allowlist covers /auth/callback?next=... on both local origins', () => {
    const urls = configValue('auth', 'additional_redirect_urls');
    expect(urls).toContain('http://127.0.0.1:3000/**');
    expect(urls).toContain('http://localhost:3000/**');
    expect(configValue('auth', 'site_url')).toBe('"http://127.0.0.1:3000"');
  });

  it('jwt expiry and refresh rotation stay at the audited values', () => {
    expect(configValue('auth', 'jwt_expiry')).toBe('3600');
    expect(configValue('auth', 'enable_refresh_token_rotation')).toBe('true');
  });

  it('auth surface the app does not offer stays off', () => {
    expect(configValue('auth', 'enable_anonymous_sign_ins')).toBe('false');
    expect(configValue('auth.sms', 'enable_signup')).toBe('false');
    expect(configValue('auth.mfa.totp', 'enroll_enabled')).toBe('false');
  });

  it('resend frequency is not the 1s spam-friendly default', () => {
    expect(configValue('auth.email', 'max_frequency')).toBe('"60s"');
  });

  it('rate limits stay at the audited local values', () => {
    expect(configValue('auth.rate_limit', 'sign_in_sign_ups')).toBe('30');
    expect(configValue('auth.rate_limit', 'token_refresh')).toBe('150');
    expect(configValue('auth.rate_limit', 'token_verifications')).toBe('30');
  });
});

describe('migration RLS coverage (static scan)', () => {
  it('every table created in migrations enables row level security', () => {
    const rls = rlsTables();
    const missing = [...createdTables()].filter((t) => !rls.has(t)).sort();
    expect(missing).toEqual([]);
  });

  it('no migration disables RLS or drops a table', () => {
    expect(sql).not.toMatch(/disable row level security/);
    expect(sql).not.toMatch(/drop table/);
  });

  it('the no-policy (service-role-only) table list is exactly the audited one', () => {
    const policies = policyTables();
    const noPolicy = [...createdTables()].filter((t) => !policies.has(t)).sort();
    expect(noPolicy).toEqual(SERVICE_ROLE_ONLY);
  });

  it('no policy is granted to anon/public and none is unconditionally true', () => {
    expect(sql).not.toMatch(/for (?:select|insert|update|delete|all) to (?:anon|public)\b/);
    expect(sql).not.toMatch(/using \(true\)/);
    expect(sql).not.toMatch(/with check \(true\)/);
  });

  it('growth_scoreboard view stays security-invoker and service-role-only', () => {
    expect(sql).toMatch(/create or replace view public\.growth_scoreboard with \(security_invoker = true\)/);
    expect(sql).toMatch(/revoke all on public\.growth_scoreboard from public, anon, authenticated/);
  });
});

describe('storage buckets (from migrations)', () => {
  it.each([
    ['job-photos', '10485760'],
    ['attachments', '26214400'],
    ['company-logos', '1048576'],
  ])('%s bucket is private with its audited size limit', (bucket, limit) => {
    const pattern = new RegExp(
      `insert into storage\\.buckets \\(id, name, public, file_size_limit, allowed_mime_types\\)\\s*values \\('${bucket}', '${bucket}', false, ${limit},`,
    );
    expect(sql).toMatch(pattern);
  });

  it('storage.objects policies exist for all three buckets and none is anon', () => {
    for (const bucket of ['job-photos', 'attachments', 'company-logos']) {
      expect(sql).toContain(`bucket_id = '${bucket}'`);
    }
    expect(sql).not.toMatch(/on storage\.objects for \w+ to (?:anon|public)\b/);
  });
});
