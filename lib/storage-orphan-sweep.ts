// Storage orphan sweep: the dry-run planner. It only classifies an inventory someone else
// gathered (storage objects vs the database rows that reference them) and produces a report.
// There is deliberately no delete/apply function here: removing files needs Kyle's approval
// of a specific report plus a verified backup, and then happens through the Storage API,
// never by deleting rows from storage.objects. See docs/storage-orphan-sweep.md.
//
// The blind spot this closes (Lane AK / PR #134): once a parent record is deleted and its
// record_attachments row is gone, a leftover file in the attachments bucket is invisible to
// the app and undeletable through it. Only a service-role inventory sees it.

export const SWEEP_BUCKETS = ['job-photos', 'attachments', 'company-logos'] as const;
export type SweepBucket = (typeof SWEEP_BUCKETS)[number];

/** Upload-then-record gaps are minutes; 30 days is deliberately far past any in-flight upload. */
export const DEFAULT_GRACE_DAYS = 30;

export type OrphanClassification =
  /** A database row references the file. Keep. */
  | 'referenced'
  /** Referenced by a signed/locked record. Keep forever; never a sweep candidate. */
  | 'protected-referenced'
  /** No row references it, it is older than the grace period, and its company still exists. */
  | 'orphan-candidate'
  /** No row references it yet, but it is inside the grace period (or its age is unknown). */
  | 'orphan-young'
  /**
   * No row references it, but it may be evidence: its company is gone (company closure leaves
   * signed-record files behind on purpose), or company existence was not verified. Manual
   * review only, never swept automatically.
   */
  | 'protected-unknown'
  /** Path does not match the shape the app writes. Manual review only. */
  | 'malformed-path'
  /** Bucket outside the three inventoried buckets. Never swept by this design. */
  | 'unknown-bucket';

export interface StorageObjectInput {
  bucket: string;
  path: string;
  /** Storage object creation time (ISO). Missing/unparseable age fails closed to orphan-young. */
  createdAt?: string | null;
  sizeBytes?: number | null;
}

export interface StorageReferenceInput {
  bucket: string;
  path: string;
  /** Where the reference lives, e.g. 'record_attachments', 'daily_logs.photos', 'companies.logo_path'. */
  source: string;
  /** True when the referencing record is signed/locked (daily_logs.signed_at, safety signatures/reopen_log). */
  protected?: boolean;
}

export interface SweepItem {
  bucket: string;
  path: string;
  classification: OrphanClassification;
  reason: string;
  ageDays: number | null;
  sizeBytes: number | null;
  referencedBy: string[];
}

export interface DanglingReference {
  bucket: string;
  path: string;
  source: string;
  protected: boolean;
}

export interface OrphanSweepReport {
  /** Always true. This planner cannot apply anything. */
  dryRun: true;
  generatedAt: string;
  graceDays: number;
  summary: Record<OrphanClassification, { count: number; bytes: number }>;
  items: SweepItem[];
  /** Database rows pointing at files storage does not hold. Report-only; fixing rows is separate work. */
  danglingReferences: DanglingReference[];
  applyGate: { allowed: false; blockers: string[] };
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const PATH_SHAPES: Record<SweepBucket, RegExp> = {
  attachments: new RegExp(`^(${UUID})/(?:drawings|documents|site-vault)/${UUID}/[^/]+$`, 'i'),
  'job-photos': new RegExp(`^(${UUID})/(?:daily-logs|loto-permits|tailgate-logs|safety-inspections)/${UUID}/[^/]+$`, 'i'),
  'company-logos': new RegExp(`^(${UUID})/[A-Za-z0-9][A-Za-z0-9_-]{0,99}\\.(?:png|jpg|jpeg)$`, 'i'),
};

/** The company id a well-formed path belongs to, or null for a malformed path / unknown bucket. */
export function sweepPathCompanyId(bucket: string, path: string): string | null {
  const shape = (PATH_SHAPES as Record<string, RegExp>)[bucket];
  const match = shape?.exec(path);
  return match ? match[1].toLowerCase() : null;
}

const key = (bucket: string, path: string) => `${bucket}\n${path}`;

export interface SweepInput {
  objects: StorageObjectInput[];
  references: StorageReferenceInput[];
  /**
   * Ids of companies that still exist. Required for any orphan-candidate: without it every
   * unreferenced file is protected-unknown, because closure leftovers cannot be told apart
   * from ordinary orphans.
   */
  existingCompanyIds?: Iterable<string> | null;
  now?: Date;
  graceDays?: number;
}

export function planStorageOrphanSweep(input: SweepInput): OrphanSweepReport {
  const now = input.now ?? new Date();
  const graceDays = input.graceDays ?? DEFAULT_GRACE_DAYS;
  if (!Number.isFinite(graceDays) || graceDays < 0) throw new Error('graceDays must be a non-negative number');
  const companies = input.existingCompanyIds == null ? null : new Set([...input.existingCompanyIds].map((id) => id.toLowerCase()));

  const refsByKey = new Map<string, StorageReferenceInput[]>();
  for (const ref of input.references) {
    const k = key(ref.bucket, ref.path);
    refsByKey.set(k, [...(refsByKey.get(k) ?? []), ref]);
  }

  const seen = new Set<string>();
  const items: SweepItem[] = [];
  for (const object of [...input.objects].sort((a, b) => key(a.bucket, a.path).localeCompare(key(b.bucket, b.path)))) {
    const k = key(object.bucket, object.path);
    if (seen.has(k)) continue; // a duplicated inventory row is one file
    seen.add(k);
    const refs = refsByKey.get(k) ?? [];
    const created = object.createdAt ? Date.parse(object.createdAt) : NaN;
    const ageDays = Number.isNaN(created) ? null : Math.floor((now.getTime() - created) / 86_400_000);
    const base = { bucket: object.bucket, path: object.path, ageDays, sizeBytes: object.sizeBytes ?? null, referencedBy: refs.map((r) => r.source) };

    if (!(SWEEP_BUCKETS as readonly string[]).includes(object.bucket)) {
      items.push({ ...base, classification: 'unknown-bucket', reason: 'Bucket is outside the inventoried set; never swept.' });
    } else if (refs.some((r) => r.protected)) {
      items.push({ ...base, classification: 'protected-referenced', reason: 'Referenced by a signed/locked record; never swept.' });
    } else if (refs.length) {
      items.push({ ...base, classification: 'referenced', reason: 'Referenced by a database row.' });
    } else {
      const companyId = sweepPathCompanyId(object.bucket, object.path);
      if (!companyId) {
        items.push({ ...base, classification: 'malformed-path', reason: 'Path does not match the shape the app writes; manual review only.' });
      } else if (!companies) {
        items.push({ ...base, classification: 'protected-unknown', reason: 'Company existence was not verified; cannot rule out a closure leftover.' });
      } else if (!companies.has(companyId)) {
        items.push({ ...base, classification: 'protected-unknown', reason: 'Company no longer exists; may be signed-record evidence left by closure. Manual review only.' });
      } else if (ageDays === null || ageDays < graceDays) {
        items.push({ ...base, classification: 'orphan-young', reason: ageDays === null ? 'Age unknown; held until a dated inventory proves it past the grace period.' : `Inside the ${graceDays}-day grace period.` });
      } else {
        items.push({ ...base, classification: 'orphan-candidate', reason: `Unreferenced, company still exists, and older than the ${graceDays}-day grace period.` });
      }
    }
  }

  const objectKeys = new Set(items.map((i) => key(i.bucket, i.path)));
  const danglingReferences = input.references
    .filter((r) => !objectKeys.has(key(r.bucket, r.path)))
    .map((r) => ({ bucket: r.bucket, path: r.path, source: r.source, protected: !!r.protected }))
    .sort((a, b) => key(a.bucket, a.path).localeCompare(key(b.bucket, b.path)));

  const summary = Object.fromEntries(
    (['referenced', 'protected-referenced', 'orphan-candidate', 'orphan-young', 'protected-unknown', 'malformed-path', 'unknown-bucket'] as OrphanClassification[]).map((c) => {
      const rows = items.filter((i) => i.classification === c);
      return [c, { count: rows.length, bytes: rows.reduce((sum, i) => sum + (i.sizeBytes ?? 0), 0) }];
    }),
  ) as OrphanSweepReport['summary'];

  return {
    dryRun: true,
    generatedAt: now.toISOString(),
    graceDays,
    summary,
    items,
    danglingReferences,
    applyGate: evaluateApplyGate({ generatedAt: now.toISOString() }, {}),
  };
}

export interface ApplyGateInput {
  /** Kyle approved this specific report (its date/count), not sweeps in general. */
  kyleApprovedThisReport?: boolean;
  /** A backup/export of the candidate files was taken and verified readable. */
  backupVerified?: boolean;
  /** A fresh dry-run on the day of applying produced the same candidate set. */
  freshDryRunMatches?: boolean;
}

/**
 * The apply gate, evaluated only. Even when every blocker clears, this module still deletes
 * nothing: the approved apply step is a separate, separately reviewed change that removes
 * exactly the approved candidate paths through the Storage API.
 */
export function evaluateApplyGate(report: { generatedAt: string }, gate: ApplyGateInput, now: Date = new Date()): { allowed: false; blockers: string[] } {
  const blockers: string[] = [];
  const ageMs = now.getTime() - Date.parse(report.generatedAt);
  if (Number.isNaN(ageMs) || ageMs < 0 || ageMs > 7 * 86_400_000) blockers.push('Report is stale or undated; re-run the dry-run inventory.');
  if (!gate.kyleApprovedThisReport) blockers.push("Kyle has not approved this specific report.");
  if (!gate.backupVerified) blockers.push('No verified backup/export of the candidate files.');
  if (!gate.freshDryRunMatches) blockers.push('No fresh dry-run matching this candidate set on the apply day.');
  blockers.push('No apply implementation exists in this change; applying is a separate reviewed step.');
  return { allowed: false, blockers };
}
