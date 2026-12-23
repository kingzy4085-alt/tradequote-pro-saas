// Storage orphan sweep: the dry-run planner and its SQL twin. Nothing here deletes a file;
// the tests pin that signed-record files and closure leftovers can never become candidates.
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { evaluateApplyGate, planStorageOrphanSweep } from '@/lib/storage-orphan-sweep';
import { bootDb, type TestDb } from './helpers/db';

const NOW = new Date('2026-12-20T12:00:00Z');
const OLD = '2026-10-01T12:00:00Z'; // 80 days before NOW
const YOUNG = '2026-12-15T12:00:00Z';
const company = randomUUID();
const goneCompany = randomUUID();
const record = randomUUID();
const file = () => `${randomUUID()}.pdf`;
const attachment = (co = company) => `${co}/drawings/${record}/${file()}`;

describe('planStorageOrphanSweep (dry-run only)', () => {
  it('classifies referenced, protected, candidate, young, closure-leftover, malformed and unknown-bucket files', () => {
    const referenced = attachment();
    const orphan = attachment();
    const young = attachment();
    const closureLeftover = attachment(goneCompany);
    const signedPhoto = `${company}/tailgate-logs/${record}/${randomUUID()}.jpg`;
    const report = planStorageOrphanSweep({
      now: NOW,
      existingCompanyIds: [company],
      objects: [
        { bucket: 'attachments', path: referenced, createdAt: OLD, sizeBytes: 10 },
        { bucket: 'attachments', path: orphan, createdAt: OLD, sizeBytes: 20 },
        { bucket: 'attachments', path: young, createdAt: YOUNG, sizeBytes: 30 },
        { bucket: 'attachments', path: closureLeftover, createdAt: OLD, sizeBytes: 40 },
        { bucket: 'job-photos', path: signedPhoto, createdAt: OLD, sizeBytes: 50 },
        { bucket: 'attachments', path: 'not-a-company/file.pdf', createdAt: OLD },
        { bucket: 'takeoffs', path: `${company}/x.pdf`, createdAt: OLD },
        { bucket: 'attachments', path: orphan, createdAt: OLD, sizeBytes: 20 }, // duplicate inventory row
      ],
      references: [
        { bucket: 'attachments', path: referenced, source: 'record_attachments' },
        { bucket: 'job-photos', path: signedPhoto, source: 'tailgate_logs.photos', protected: true },
        { bucket: 'company-logos', path: `${company}/logo.png`, source: 'companies.logo_path' },
      ],
    });
    const byPath = new Map(report.items.map((i) => [`${i.bucket}/${i.path}`, i.classification]));
    expect(report.dryRun).toBe(true);
    expect(report.items).toHaveLength(7);
    expect(byPath.get(`attachments/${referenced}`)).toBe('referenced');
    expect(byPath.get(`attachments/${orphan}`)).toBe('orphan-candidate');
    expect(byPath.get(`attachments/${young}`)).toBe('orphan-young');
    expect(byPath.get(`attachments/${closureLeftover}`)).toBe('protected-unknown');
    expect(byPath.get(`job-photos/${signedPhoto}`)).toBe('protected-referenced');
    expect(byPath.get('attachments/not-a-company/file.pdf')).toBe('malformed-path');
    expect(byPath.get(`takeoffs/${company}/x.pdf`)).toBe('unknown-bucket');
    expect(report.summary['orphan-candidate']).toEqual({ count: 1, bytes: 20 });
    expect(report.danglingReferences).toEqual([
      { bucket: 'company-logos', path: `${company}/logo.png`, source: 'companies.logo_path', protected: false },
    ]);
    expect(report.applyGate.allowed).toBe(false);
  });

  it('fails closed: no company inventory or no object age means no candidates', () => {
    const orphan = attachment();
    const noCompanies = planStorageOrphanSweep({ now: NOW, objects: [{ bucket: 'attachments', path: orphan, createdAt: OLD }], references: [] });
    expect(noCompanies.items[0].classification).toBe('protected-unknown');
    const noAge = planStorageOrphanSweep({ now: NOW, existingCompanyIds: [company], objects: [{ bucket: 'attachments', path: orphan }], references: [] });
    expect(noAge.items[0].classification).toBe('orphan-young');
    const badGrace = () => planStorageOrphanSweep({ now: NOW, graceDays: -1, objects: [], references: [] });
    expect(badGrace).toThrow();
  });

  it('the apply gate never opens from this module, even with every approval present', () => {
    const gate = evaluateApplyGate(
      { generatedAt: NOW.toISOString() },
      { kyleApprovedThisReport: true, backupVerified: true, freshDryRunMatches: true },
      NOW,
    );
    expect(gate.allowed).toBe(false);
    expect(gate.blockers).toEqual(['No apply implementation exists in this change; applying is a separate reviewed step.']);
    const stale = evaluateApplyGate({ generatedAt: OLD }, {}, NOW);
    expect(stale.blockers.length).toBeGreaterThan(1);
  });
});

describe('20261220150000_storage_orphan_sweep.sql on embedded Postgres', () => {
  const owner = { id: '00000000-0000-4000-8000-000000001501', email: 'owner@alpha.ca' };
  let t: TestDb<'owner'>;
  let alpha: string;
  const paths: Record<string, string> = {};

  beforeAll(async () => {
    t = await bootDb({ owner }); // runs every migration, including the sweep functions
    alpha = await t.createCompany('owner', 'Alpha Electric');
    // Seed rows are planted past the photo/signature guard triggers, as a service-role
    // inventory would find them already in place; the report functions are what is tested.
    await t.asSystem('set session_replication_role = replica');
    // Real Supabase storage.objects carries these; the test stub does not.
    await t.asSystem('alter table storage.objects add column created_at timestamptz, add column metadata jsonb');
    const rec = randomUUID();
    const plant = async (bucket: string, path: string, createdAt: string) => {
      await t.asSystem('insert into storage.objects (bucket_id, name, created_at, metadata) values ($1, $2, $3, $4)', [
        bucket, path, createdAt, JSON.stringify({ size: 1234 }),
      ]);
      return path;
    };
    paths.referenced = await plant('attachments', `${alpha}/drawings/${rec}/${file()}`, OLD);
    paths.orphan = await plant('attachments', `${alpha}/documents/${rec}/${file()}`, OLD);
    paths.young = await plant('attachments', `${alpha}/site-vault/${rec}/${file()}`, YOUNG);
    paths.closure = await plant('attachments', `${goneCompany}/drawings/${rec}/${file()}`, OLD);
    paths.signedPhoto = await plant('job-photos', `${alpha}/tailgate-logs/${rec}/${randomUUID()}.jpg`, OLD);
    paths.logo = await plant('company-logos', `${alpha}/logo-1.png`, OLD);
    paths.malformed = await plant('attachments', 'stray.pdf', OLD);
    await t.asSystem(
      `insert into public.record_attachments (company_id, module, record_id, path, file_name, content_type, size_bytes)
       values ($1, 'drawings', $2, $3, 'Sheet.pdf', 'application/pdf', 1234)`,
      [alpha, rec, paths.referenced],
    );
    await t.asSystem(
      `insert into public.tailgate_logs (company_id, title, status, photos, signatures)
       values ($1, 'Morning tailgate', 'Completed', $2::jsonb, $3::jsonb)`,
      [alpha, JSON.stringify([paths.signedPhoto]), JSON.stringify([{ slot: 'supervisor' }])],
    );
    await t.asSystem('update public.companies set logo_path = $1 where id = $2', [paths.logo, alpha]);
    // A dangling reference: a daily log photo storage does not hold.
    paths.dangling = `${alpha}/daily-logs/${rec}/${randomUUID()}.jpg`;
    await t.asSystem(
      `insert into public.daily_logs (company_id, title, status, photos) values ($1, 'Day one', 'Open', $2::jsonb)`,
      [alpha, JSON.stringify([paths.dangling])],
    );
  });

  it('reports the same classifications as the planner, service-role only', async () => {
    const rows = await t.asService<{ path: string; classification: string; size_bytes: number }>(
      'select path, classification, size_bytes from public.storage_orphan_report(30, $1)', [NOW.toISOString()],
    );
    const byPath = new Map(rows.map((r) => [r.path, r.classification]));
    expect(byPath.get(paths.referenced)).toBe('referenced');
    expect(byPath.get(paths.orphan)).toBe('orphan-candidate');
    expect(byPath.get(paths.young)).toBe('orphan-young');
    expect(byPath.get(paths.closure)).toBe('protected-unknown');
    expect(byPath.get(paths.signedPhoto)).toBe('protected-referenced');
    expect(byPath.get(paths.logo)).toBe('referenced');
    expect(byPath.get(paths.malformed)).toBe('malformed-path');
    expect(rows.find((r) => r.path === paths.orphan)?.size_bytes).toBe(1234);

    const dangling = await t.asService<{ path: string; source: string }>('select path, source from public.storage_dangling_references()');
    expect(dangling).toEqual([{ path: paths.dangling, source: 'daily_logs.photos' }]);

    expect(await t.fails('owner', 'select * from public.storage_orphan_report()')).toMatch(/permission denied/i);
    expect(await t.fails(null, 'select * from public.storage_orphan_report()')).toMatch(/permission denied/i);
  });
});
