// Lane CH guard: pins docs/files-export-implementation.md so the build plan
// for the files-inclusive export cannot silently weaken — caps, owner rank
// 5, no signed URLs, no new zip dependency, closure verified-or-waiver.
// Checklist only — this test reads the doc, package.json, and the current
// export route; it touches no DB, storage, or network.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const doc = readFileSync('docs/files-export-implementation.md', 'utf8');
const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  engines?: Record<string, string>;
};
const route = readFileSync('app/api/account/export/route.ts', 'utf8');

describe('files-inclusive export implementation checklist', () => {
  it('is checklist only: nothing built, merged, or deleted', () => {
    expect(doc).toContain('checklist only — nothing here is built');
    expect(doc).toContain('writes no app\ncode');
    expect(doc).toContain('deletes nothing');
    expect(doc).toContain('Merge nothing');
    expect(doc).toContain('acb856d');
    expect(doc).toContain('6d8587f');
  });

  it('builds on lane BS and names its expired push honestly', () => {
    expect(doc).toContain('docs/files-export-spec.md');
    expect(doc).toContain('489 lines, guard 14 tests');
    expect(doc).toContain('its push approval expired');
    expect(doc).toContain('re-validate this checklist against the\nlanded text');
    // Prerequisites: v2 JSON and closure buckets land before the build.
    expect(doc).toContain('PR #108');
    expect(doc).toContain('PR #134');
    expect(doc).toContain('no\n      export-then-delete path for files is offered');
  });

  it('cites the export route and storage libs it starts from', () => {
    for (const cite of [
      'app/api/account/export/route.ts',
      'lib/company-export.ts',
      'lib/company-closure.ts',
      'lib/attachments.ts',
      'lib/daily-log.ts',
      'lib/records.ts',
      'lib/company-logo.ts',
      'lib/roles.ts',
      'lib/api.ts',
      'tests/helpers/fake-supabase.ts',
      'owner-tools.tsx',
    ]) {
      expect(doc).toContain(cite);
    }
    expect(doc).toContain('EXPORT_VERSION = 1');
    expect(doc).toContain('COMPANY_FILE_BUCKETS');
    expect(doc).toContain('listCompanyFiles');
    expect(doc).toContain('No `takeoffs` bucket exists');
    for (const bucket of ['job-photos', 'attachments', 'company-logos']) {
      expect(doc).toContain(bucket);
    }
  });

  it('pins the current route gate the bundle must copy', () => {
    // At checklist base the JSON route is owner-only with a 60s limit; the
    // implementing lane copies this gate instead of inventing a new one.
    expect(route).toContain('requireApi({ minRank: 5 })');
    expect(route).toContain('export const maxDuration = 60');
    expect(route).toContain("'Cache-Control': 'no-store'");
    expect(doc).toContain('minRank: 5');
    expect(doc).toContain('maxDuration = 60');
    expect(doc).toContain('lapsed owners export');
    expect(doc).toContain('no admin tier');
  });

  it('pins part caps: 200 MiB, 1,000 files, no total cap', () => {
    expect(doc).toContain('200 MiB');
    expect(doc).toContain('209,715,200');
    expect(doc).toContain('1,000');
    expect(doc).toContain('MAX_PART_BYTES');
    expect(doc).toContain('MAX_PART_FILES');
    expect(doc).toContain('no total hard cap');
    expect(doc).toContain('never a refusal or truncation');
    // Caps make ZIP64 unnecessary and bound resume loss to one part.
    expect(doc).toContain('No ZIP64 needed, by construction');
    expect(doc).toContain('Resume is per part');
    expect(doc).toContain('No HTTP\n      Range');
  });

  it('streaming zip writer is $0 and existing-runtime only', () => {
    expect(doc).toContain('no new dependency');
    expect(doc).toContain('node:zlib');
    expect(doc).toContain('createDeflateRaw');
    expect(doc).toContain('node:crypto');
    expect(doc).toContain('data\n    descriptor');
    expect(doc).toContain('Backpressure honoured');
    expect(doc).toContain('never the whole part, never the whole bundle');
    // package.json at base really has no zip library to lean on.
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const zipDep of ['archiver', 'jszip', 'fflate', 'yazl', 'adm-zip', 'unzipper', 'node-stream-zip']) {
      expect(deps).not.toHaveProperty(zipDep);
    }
    expect(pkg.engines?.node).toContain('>=22.18.0');
  });

  it('manifest and checksums are computed while streaming', () => {
    expect(doc).toContain('ScopeIron-company-export-bundle');
    expect(doc).toContain('bundle_version: 1');
    expect(doc).toContain('export_id');
    expect(doc).toContain('checksums.sha256');
    expect(doc).toContain('sha256sum -c');
    expect(doc).toContain('bytes actually written to the\n      zip');
    expect(doc).toContain('manifest.json`, then\n      `checksums.sha256` **last**');
    expect(doc).toContain('size or hash mismatch aborts the part');
    expect(doc).toContain('exported_by: "company owner"');
  });

  it('inventory fails whole and states the attachments blind spot', () => {
    expect(doc).toContain('Recorded-but-missing/unreadable → fail whole');
    expect(doc).toContain('Incomplete listing');
    expect(doc).toContain('unrecorded_found');
    expect(doc).toContain('Attachments blind spot stated');
    expect(doc).toContain('invisible to the owner');
    expect(doc).toContain('Never claim "every file"');
    expect(doc).toContain('no service-role\n      read inside the owner export');
    expect(doc).toContain('signed_evidence: true');
  });

  it('no signed URLs and no secrets, by construction and grep gate', () => {
    expect(doc).toContain('Signed URLs never appear in the bundle');
    expect(doc).toContain('no `createSignedUrl` / `createSignedUrls`');
    expect(doc).toContain('links-only export is\n      rejected at any expiry');
    for (const secret of ['token_hash', 'invitation `token`', 'Stripe customer/subscription ids', 'owner login\n      email']) {
      expect(doc).toContain(secret);
    }
    expect(doc).toContain('No emailing the bundle');
    expect(doc).toContain('no server-side copy');
    expect(doc).toContain('createSupabaseAdminClient');
  });

  it('closure verifies or waives before any delete', () => {
    expect(doc).toContain('No delete before export\n      verified or waived');
    expect(doc).toContain('never pre-checked');
    expect(doc).toContain('waiver');
    expect(doc).toContain('unchecked-by-default');
    expect(doc).toContain('billing\n      cancelled fail-closed');
    expect(doc).toContain('close_company');
    expect(doc).toContain('protected-unknown');
    expect(doc).toContain('does not\n      authorize sweeping');
  });

  it('tests use stubbed storage fixtures with injectable caps', () => {
    expect(doc).toContain('Fixture/stubbed storage only');
    expect(doc).toContain('fake storage');
    expect(doc).toContain('injectable parameters');
    expect(doc).toContain('split-by-bytes and split-by-count');
    expect(doc).toContain('tampering one byte fails verification');
    expect(doc).toContain('Registry tripwire');
    expect(doc).toContain('Throwaway company');
    expect(doc).toContain('memory bound is asserted, not assumed');
  });

  it('memory and timeout budget is explicit', () => {
    expect(doc).toContain('Do not raise it to make oversized parts pass');
    expect(doc).toContain('25 MiB');
    expect(doc).toContain('must not repeat `res.blob()`');
    expect(doc).toContain('Content-Length');
    expect(doc).toContain('One concurrent export per');
    expect(doc).toContain('truncated zip is never delivered as success');
  });

  it('contains no personal contact details', () => {
    expect(doc).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
    expect(doc).not.toMatch(/(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/);
  });
});
