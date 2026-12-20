# Storage orphan sweep — design (dry-run only, NOT APPLIED)

Status: design + read-only inventory functions + dry-run planner. Nothing in this change
connects to production storage, deletes a file, or applies the migration. Applying the
migration and any later removal are separate steps behind the gate at the bottom.

## The blind spot

Files are uploaded to storage first and recorded in the database second. If the recording
step never happens, or a parent record is deleted and the storage removal fails or is
refused by storage rules, the file stays behind with no database row pointing at it. From
then on it is invisible to the app and undeletable through it (Lane AK / PR #134). Company
closure has the same hole: `COMPANY_FILE_BUCKETS` in `lib/company-closure.ts` lists
`job-photos` and `company-logos` but not `attachments`, so closing a company leaves every
attachment behind. Only a service-role inventory of storage vs database rows sees these.

## Inventory: buckets vs the rows that reference them

| Bucket | Path shape | Referenced by | Protected when |
|---|---|---|---|
| `attachments` | `<company>/<drawings\|documents\|site-vault>/<record>/<file>` | `record_attachments.path` | never signed; a live row means keep |
| `job-photos` | `<company>/<daily-logs\|loto-permits\|tailgate-logs\|safety-inspections>/<record>/<file>` | `daily_logs.photos`, `tailgate_logs.photos`, `safety_inspections.photos`, `loto_permits.photos` (jsonb arrays) | daily log `signed_at` set; safety record `signatures` or `reopen_log` non-empty |
| `company-logos` | `<company>/<file>.(png\|jpg\|jpeg)` | `companies.logo_path` | n/a; a live row means keep |

Any other bucket (for example a legacy `takeoffs` bucket) is reported as `unknown-bucket`
and is never swept by this design. The reverse inventory — rows pointing at files storage
does not hold — is reported as dangling references; repairing rows is separate work.

## Classification (identical in SQL and in `lib/storage-orphan-sweep.ts`)

- `referenced` — a database row points at the file. Keep.
- `protected-referenced` — referenced by a signed/locked record. Keep forever; signed
  evidence is never a sweep candidate, at any age.
- `orphan-candidate` — no row references it, its company still exists, and it is older
  than the grace period. The only class a future apply step may remove.
- `orphan-young` — unreferenced but inside the grace period, or age unknown. The
  upload-then-record gap is minutes; the default grace is **30 days**, far past any
  in-flight upload, a slow retry, or a clock skew. Unknown age fails closed here.
- `protected-unknown` — unreferenced and its company no longer exists (or company
  existence was not verified). Closure deliberately leaves signed-record files behind, so
  these may be evidence; they are manual-review only, forever, never auto-swept. This is
  also why a live-company orphan is safe to candidate: a signed record in a live company
  cannot be deleted, so its files would still be referenced.
- `malformed-path` — path does not match the shape the app writes. Manual review only.
- `unknown-bucket` — outside the three inventoried buckets. Never swept.

## Pieces

- `supabase/migrations/20261220150000_storage_orphan_sweep.sql` — read-only functions
  `storage_referenced_paths()`, `storage_orphan_report(grace_days, now)`,
  `storage_dangling_references()`. Execute is revoked from `public`/`anon`/`authenticated`
  and granted to `service_role` only. No writes, no deletes, no cron.
- `lib/storage-orphan-sweep.ts` — pure dry-run planner over an inventory gathered by a
  future service-role job (storage list + the SQL functions above). It has no delete or
  apply function on purpose; `evaluateApplyGate` only lists blockers.
- `tests/storage-orphan-sweep.test.ts` — planner classifications, fail-closed cases, and a
  PGlite rehearsal of the migration (all migrations run; report classifications and
  service-role-only execute are asserted). The PGlite storage stub lacks
  `storage.objects.created_at`/`metadata`, so the test adds them, matching real Supabase.

## Dry-run report shape

```jsonc
{
  "dryRun": true,
  "generatedAt": "2026-12-20T12:00:00.000Z",
  "graceDays": 30,
  "summary": { "orphan-candidate": { "count": 3, "bytes": 1048576 }, /* …every class… */ },
  "items": [{ "bucket": "attachments", "path": "<company>/drawings/<record>/<file>.pdf",
              "classification": "orphan-candidate", "reason": "…", "ageDays": 80,
              "sizeBytes": 1234, "referencedBy": [] }],
  "danglingReferences": [{ "bucket": "job-photos", "path": "…", "source": "daily_logs.photos", "protected": false }],
  "applyGate": { "allowed": false, "blockers": ["…"] }
}
```

Reports contain storage paths (company/record ids) — treat them as internal, never publish.

## Apply gate (future, separate change; nothing here applies)

All of these, in order, before any file is removed:

1. Dry-run report generated service-role-side, reviewed, and **Kyle approves that specific
   report** (date + candidate count/bytes), not sweeps in general.
2. Candidate files exported/backed up and the backup verified readable.
3. Fresh dry-run on the apply day produces the same candidate set (report ≤ 7 days old).
4. Removal through the Storage API `remove()` in small batches of exactly the approved
   candidate paths — never `delete from storage.objects`, never a wildcard/prefix delete,
   never `protected-*`, `orphan-young`, `malformed-path`, or `unknown-bucket` rows.
5. Post-apply dry-run confirms candidates are gone and no referenced/protected file moved;
   result reported with counts.
6. No scheduled auto-delete. If this ever becomes recurring, it stays report-first with
   Kyle's approval per run until he says otherwise in writing.

Known follow-ups outside this partition: adding `attachments` to company closure's bucket
list, and deciding retention for `protected-unknown` closure leftovers (privacy deletion
vs evidence retention) — both need their own lane and Kyle's call.
