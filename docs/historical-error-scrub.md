# Historical error scrub — cleanup specification

Status: **specification only. Nothing in this document is implemented,
merged, deployed, or proven in production.** This lane (CO) adds no
runtime code, no migration, and no script. It specifies how error text
already stored by the current outreach code — in
`outreach_send_log.detail` and `outreach_leads.last_error` — is
inventoried, backed up, replaced in batches, and verified, without
the stored values ever being read out, exported, or pasted anywhere.
Nothing in this spec authorizes a merge, a deploy, a seed, a send, or
a delete, and no checklist moves on this doc. Running the cleanup
itself needs its own explicit approval (section 6); approving this
spec is not that approval.

## Sources and current state

| Source | State | What it owns here |
| --- | --- | --- |
| Base `release/v1` @ `acb856d` | Inspected directly: `lib/outreach.ts`, `lib/growth-events.ts`, `lib/automation.ts`, the outreach and growth migrations, the automation housekeeping migration, the Sentry configs | The historical writers, schema, and retention facts cited below. Production was still on the older `6d8587f` build (Vercel Hobby daily deployment limit) when this was written, so none of this is live proof either way. |
| Lane CL | `docs/outreach-error-scrub.md` + guard, **local only at `8d9f972` — guard 17/17 locally, not on the remote** | CL specifies scrubbing at the source so new rows are safe by construction, and names historical cleanup as its section 5. This doc is that cleanup's detailed contract. Do not cite CL as merged. The canonical forms are restated here so this spec stands alone; if CL is pushed under a fresh approval, the two docs must agree, especially on the shared code allowlist (section 3). |

## 1. What "historical" means, cited

Scrubbing at the source (CL) stops new leaks; it does not clean rows
already written. On the base, these writers put raw provider body
text or thrown message text into retained database fields:

| Site | What may already be stored |
| --- | --- |
| `lib/outreach.ts:481` | Batch 4xx refusal: ``detail = `HTTP ${res.status}: ${(await res.text()).slice(0, 200)}` `` — 200 chars of raw Brevo body |
| `lib/outreach.ts:482` | That `detail` → `outreach_leads.last_error` |
| `lib/outreach.ts:483` | That `detail` → `outreach_send_log.detail` via `finish('refused', …)` |
| `lib/outreach.ts:486` | Batch non-OK outside 4xx (5xx): throws the same `` `HTTP ${status}: ${body slice 200}` `` string |
| `lib/outreach.ts:498-499` | Catch (5xx throw, fetch throw, timeout): `err.message` verbatim → `last_error` and `detail`, lead and log marked `uncertain` |
| `lib/outreach.ts:246` / `:248` | Seed thrown error: `err.message` → `detail` → `outreach_send_log.detail` |

Provider error bodies can echo submitted values — the recipient
address, contact/company name, subject, the unsubscribe URL in the
headers — and thrown messages can carry URLs, addresses, and header
values. Truncation is not scrubbing: the first 200 chars are exactly
where an echoed recipient sits. Whether any such row exists in
production is unknown until the count-only inventory (section 4);
this spec does not assert that it does, and nobody needs to look at a
value to find out.

Adjacent field, inventory only: `growth_events.last_error` is
written at `lib/growth-events.ts:244` from `HTTP ${res.status}` or
`err.name` only — no body, no message. It is counted in the
inventory (section 4) so the claim "already canonical" is measured,
not assumed, but it is **not** updated by this cleanup. If its
non-conforming count is non-zero, that is a separate decision with
its own approval naming that table.

**No app code reads `last_error` or `detail` back.** Seed proof
selects `id` (`lib/outreach.ts:257`), follow-up proof and the domain
cap select other columns, and the scoreboard
(`lib/outreach.ts:526-527`) is counts only, never addresses. The
send log's `email`, `subject`, `consent_basis`, and `consent_source`
are the consent record, written before the send
(`lib/outreach.ts:226`, `:459`) — they are preserved exactly
(section 6), never scrub targets. Replacing the error text therefore
changes no app behaviour, provided status/outcome semantics stay put.

**Changed 2026-12-30: `detail` is now read back in one way.** A send from a
subdomain ends its `detail` with `[from <sending address>]`
(`docs/sending-domains.md`), and follow-ups use it to keep the same
sender. Any cleanup must keep that ending exactly. If it is replaced by
`Scrubbed`, that lead's follow-ups stop rather than switch sender.

## 2. Schema and retention, cited

- `outreach_send_log.detail` is `text`, nullable, no length or
  format check (`supabase/migrations/20261217130000_outreach_consent_and_log.sql:26-39`);
  `outcome` is checked to
  `attempted`/`sent`/`refused`/`uncertain` (`:34`). Row level
  security is on, all access revoked from `public`/`anon`/
  `authenticated`, `select, insert, update` granted to
  `service_role` only (`:43-45`).
- `outreach_leads` exists in production only; the migration adds
  consent columns and skips the table elsewhere
  (`20261217130000…sql:5,10-18`). The definitions of `last_error`,
  `status`, and `brevo_message_id` are **not in the repo**. Before
  any update, the operator verifies the production column type and
  any constraint on `last_error` by count/metadata only, and the
  update uses the same guarded-existence pattern as the migration.
  Nothing here assumes either.
- `growth_events.last_error` is `text`, nullable
  (`supabase/migrations/20261217120000_growth_events.sql:22`), same
  service-role-only posture (`:31-33`).
- **No retention job touches these tables.** The housekeeping
  function (`automation_housekeeping`,
  `supabase/migrations/20261104000210_automation.sql:605-632`,
  summarised at `lib/automation.ts:6-8`) expires invitations (30
  days), Stripe events (90 days), AI usage (13 months), resolved
  alerts (90 days), automation events (24 months), automation runs
  (13 months), and digest sends (90 days) — `outreach_send_log`,
  `outreach_leads`, and `growth_events` are not in the list. Error
  text in these fields is retained indefinitely until someone
  replaces or deletes it, and every database backup, export, and
  point-in-time-recovery window inherits it for as long as that copy
  lives. That is why the cleanup is replace-in-place plus a backup
  expiry decision (sections 5 and 8), not "wait for retention".

## 3. Conformance classes and replacement mapping

A stored value is conforming only if it is exactly one of the
canonical forms (CL section 3, restated):

```text
NULL
HTTP 400
HTTP 400 (code invalid_parameter)   — allowlisted code only
Network error
Scrubbed                            — historical placeholder, post-cleanup only
```

Everything else is non-conforming, including
`HTTP 400: <provider body>`, `HTTP 400 (code <unverified>)`, any
thrown message, an empty or whitespace-only string, and a status
outside 100–599. The conformance check is exact canonical form, not
a loose regex: a value like `HTTP 400 (code <anything>)` is
non-conforming until the code is verified against the allowlist.

Replacement mapping, applied to `detail` and `last_error` only:

| Stored value class | Becomes |
| --- | --- |
| Conforming (above, except `Scrubbed` before cleanup) | Unchanged |
| Non-conforming with a parseable leading `HTTP <status>`, status 100–599 | `HTTP <status>` — body, message, and any unverified code dropped |
| Any other non-conforming value | `Scrubbed`, a historical-only placeholder runtime code never writes |

- **Replace, don't delete.** Rows are never deleted by this cleanup,
  and values are never set to `NULL` to fake a clean history:
  `NULL` means "no error recorded", `Scrubbed` means "an error was
  recorded and its text was removed". The distinction is the audit
  trail.
- The code allowlist is exact membership, verified, fail-closed —
  candidate entries are CL's Brevo list (`unauthorized`,
  `permission_denied`, `account_under_validation`,
  `invalid_parameter`, `missing_parameter`, `document_not_found`,
  `method_not_allowed`, `not_acceptable`), each verified against
  Brevo's current API documentation or a captured fixture at
  implementation time, and any code that cannot be verified drops
  out. Transactional (Lane CB), outreach (CL), and this cleanup
  share one allowlist; three drifting lists are how a code verified
  for one path leaks through another. A code is preserved only when
  the whole value is already exactly canonical; the cleanup never
  promotes a body-bearing value into `HTTP <status> (code …)` by
  parsing a code out of it.
- **No check constraint in the cleanup.** A `CHECK` enumerating
  canonical forms would duplicate the TypeScript allowlist in SQL
  (drift), and a constraint violation inside `finish()` would leave
  log rows stuck at `attempted`. Revisit only as its own decision,
  generated from the same list. The `outreach_leads` definition is
  production-only (section 2), so any constraint there needs the
  guarded-migration pattern.
- **No new field smuggles the old value back.** No `raw`,
  `provider_message`, or debug column is added to either table to
  hold what was scrubbed, in the database, a summary, or a log line.

## 4. Inventory: read-only, count-only, no values

The inventory answers "how many rows, in which class" and nothing
else. **Count-only, no values** is the whole design:

- **Queries return counts only.** Each query aggregates
  `count(*)` grouped by table, field, conformance class (section 3),
  and — where useful — `outcome`/`status` and calendar month. The
  stored value is used inside a `CASE` classification only; it is
  never in the select list, never `DISTINCT`-listed, never sampled,
  and row ids, emails, subjects, and consent sources are never
  selected. No `max(length(...))` fishing, no "just one example row
  to see what it looks like".
- **Read-only execution.** The inventory runs in a read-only
  transaction (`BEGIN READ ONLY` … `ROLLBACK`, or the platform's
  read-only equivalent) with a statement timeout, as the service
  role, during a quiet window. It writes nothing, takes no lock
  that blocks sends, and is safe to re-run; the same queries are
  the before/after verification (section 7), so they are saved
  with the cleanup record.
- **Nothing leaves the database except counts.** Do not select,
  paste, screenshot, or attach values in a PR, issue, chat, ticket,
  or n8n execution to prove they exist. What gets recorded is:
  timestamp, the query text (or its hash), and the counts table.
  Counts reconcile before anyone proceeds: class counts sum to the
  non-null total per field, and field totals sum against
  `count(*)` per table.
- **Zero is a valid result.** If the non-conforming count is zero
  for both fields, the cleanup stops there: record the counts, run
  no update, take no backup of values, and still do the log/Sentry
  count check (section 8). A zero count is proof enough; nobody
  goes looking at values to double-check it.
- The same count-only rule covers the adjacent sinks: Sentry event
  counts and date ranges, platform log hit counts, and n8n
  execution counts (section 8) — counts and dates recorded, values
  never pasted anywhere.
- `growth_events.last_error` is inventoried the same way and
  reported as its own line; a non-zero non-conforming count there
  does not silently join this cleanup (section 1).

## 5. Backup before update

The update is destructive to the stored text by design, so it is
preceded by a backup whose own handling is part of the spec —
a backup of unscrubbed values is itself a copy of the leak:

- **Prefer a point-in-time checkpoint over a value export.** Record
  the provider PITR timestamp / snapshot id taken immediately
  before the first batch, and confirm the restore window covers
  the verification period. No new file containing values is created
  if PITR suffices.
- If a scoped export is genuinely needed for column-level rollback
  (id + the two fields, nothing else — no email, subject, or
  consent columns), it is encrypted at rest, access-restricted to
  the operator, stored outside the repo, and given an expiry date
  at creation: deleted once verification passes (section 7), with
  the deletion recorded. It is never attached to a PR, issue, chat,
  or ticket, and its contents are never printed to prove it exists;
  existence is proven by row count matching the inventory.
- **Restore is rehearsed before it is needed.** If the export route
  is chosen, restore it into a scratch database first and check row
  counts against the inventory. A backup that has never been
  restored is a hope, not a backup.
- **Rollback is column-scoped and time-boxed.** Rolling back
  restores only `detail`/`last_error` by id from the backup — never
  a whole-table restore, which would revert consent, status, and
  send records written since. Rollback reintroduces the unscrubbed
  text, so it is a deliberate, approved, recorded act with a
  re-scrub date, not a quiet undo.
- Record in the cleanup log: checkpoint timestamp/id or export
  location and owner, expiry date, and the inventory counts it
  corresponds to. No values.

## 6. Batch update: approval gate and mechanics

- **Separate explicit approval.** The update runs only after Kyle
  approves a statement naming: the two tables and fields, the
  inventoried non-conforming counts, the section 3 mapping, the
  backup taken (section 5), and the run window. Approval of this
  spec, of CL, or of the implementing PR is not approval to run the
  update. If approval expires or the window passes, the run stops
  and waits for a fresh approval — no silent retry, no "while I'm
  here" extension to other tables or fields.
- **No new leaks during the run.** Either the CL runtime scrub is
  already deployed to production on scopeiron.ca, or
  `sending_enabled` is off and the outreach crons are paused for
  the window — one of the two, stated in the approval. The update
  carries a cutoff (rows created before the inventory timestamp);
  anything written after the cutoff is inventoried separately
  afterwards, never swept in uncounted.
- **Batched and idempotent.** Update in bounded batches by id
  (for example `WHERE id IN (SELECT id … WHERE <non-conforming>
  LIMIT 500)` per transaction, with lock and statement timeouts),
  reporting rows changed per batch as counts only. The predicate
  is the exact section 3 classification, so the update is
  idempotent: a second full run changes zero rows, and a run
  interrupted mid-way resumes by simply re-running — already
  scrubbed rows no longer match. Stop conditions: any batch error,
  any count that disagrees with the inventory, or the window
  ending. On stop, record batches completed and counts; do not
  improvise a fix against production data.
- **Only two columns change.** The `SET` clause touches `detail`
  on `outreach_send_log` and `last_error` on `outreach_leads`,
  nothing else. `status`, `outcome`, `sent_at`, `finished_at`,
  `provider_message_id`/`brevo_message_id`, consent fields, and
  seed rows are untouched — the send log is the consent record,
  and seed proof (`lib/outreach.ts:257`), follow-up eligibility,
  and the domain cap read none of the scrubbed text (section 1).
  No row is deleted; no `attempted` row is "tidied" into another
  outcome.
- The `outreach_leads` update is guarded on the table existing
  (production-only, section 2), and its `last_error` column type
  is verified before the first batch. The cleanup lands as its own
  reviewable step — migration or operator script — beside the CL
  implementing PR, reviewed like code, with the exact SQL in the
  PR and only counts in the run record.

## 7. Verification

Verification is the inventory run again, plus reconciliation —
still count-only, no values eyeballed:

1. **Non-conforming count is zero** for `detail` and `last_error`,
   using the identical saved queries from section 4.
2. **Totals reconcile.** Per field: null + canonical + `Scrubbed`
   equals the pre-cleanup total; the increase in canonical +
   `Scrubbed` equals the pre-cleanup non-conforming count; table
   row counts are unchanged (nothing deleted, nothing inserted).
3. **Nothing else moved.** Counts by `outcome`, by lead `status`,
   and by `consent_basis` (including `seed_test`) are identical
   before and after; seed proof, follow-up eligibility, and cap
   counts compute identically.
4. **Idempotence proven by count.** A dry re-run of the update
   predicate matches zero rows.
5. **App smoke, counts only.** The scoreboard reads the same
   counts as before; no summary, log line, or response contains a
   stored value, because none ever selects one.
6. **Seed gate stays honest.** Cleanup does not satisfy the scrub
   gate: `seedProven` (`lib/outreach.ts:256-260`, enforced at
   `:289-292`) checks only `consent_basis`, `outcome`, and age, so
   it cannot tell a pre-scrub seed from a post-scrub one. Keep
   `sending_enabled` off until a fresh own-inbox seed has run
   after the CL scrub deploy, and do not delete the old seed row
   to force it — the row is a send record. Whether that gate stays
   procedural or gains a code-level cutoff is CL's decision; the
   default is procedural plus checklist.
7. **Backup expiry executed.** Once 1–5 pass, the section 5 export
   (if any) is deleted on its expiry date and the deletion
   recorded; the PITR window is noted so everyone knows until
   when unscrubbed text still exists in backups.
8. The cleanup record — inventory counts, approval, backup
   reference and expiry, per-batch changed counts, verification
   counts — is filed with counts and dates only. If any number
   does not reconcile, sending stays off and the discrepancy is
   investigated from counts, not by reading values out.

## 8. Sentry, platform logs, and n8n: retention and rotation

Replacing database text does not purge copies already written
elsewhere. `sentry.server.config.ts` and `sentry.edge.config.ts`
call `Sentry.init` with DSN/environment/`tracesSampleRate` only —
no `beforeSend`, no `beforeBreadcrumb`, no PII scrubbing
configured — and `instrumentation.ts` exports
`onRequestError = Sentry.captureRequestError`, so an escaping cron
error reached Sentry with its message intact, and `console.error`
lines went to the platform log store regardless. Summary JSON may
also sit in n8n execution records. For each sink, in order:

1. **Count-only search.** Operator searches each sink for the
   outreach failure shapes and records hit counts and date ranges
   only. Values found are never pasted into a PR, issue, chat, or
   ticket to prove the hit.
2. **Key material means rotate first.** If a search finds anything
   that looks like key material — Brevo API key, cron secret,
   unsubscribe secret — rotate that credential first and ask
   questions after; scrubbing a log does not un-leak a key. Record
   which credential was rotated and when, never its value.
3. **Recipient data is a retention decision.** If a search finds a
   real recipient address, token, or subject, that is a
   retention/access decision for Kyle: delete the Sentry events,
   shorten or purge platform log retention where the platform
   allows, and purge n8n execution history per its retention
   settings — or explicitly accept the remaining retention window
   in writing. Either way the decision and date are recorded with
   counts only.
4. **Backups expire on their own clock.** Database PITR windows
   and snapshots taken before the cleanup still hold unscrubbed
   text until they age out (section 5); the cleanup record states
   that date so "scrubbed" is never claimed earlier than it is
   true.
5. `sendDefaultPii` stays unset/false, and no `beforeSend` added
   later is treated as a substitute for source scrubbing — by the
   time it runs, the database row and platform log already hold
   the text.

## 9. Tests owed by the implementing PR

Fixture rows only, obviously fake canary strings, no real
addresses, no production data. The cleanup SQL/script and the
inventory queries are tested together:

1. **Classification fixtures.** Rows holding each class: `NULL`,
   `HTTP 400`, `HTTP 400 (code invalid_parameter)`,
   `HTTP 400 (code <unverified>)`, `HTTP 400: <canary body>`,
   a thrown-message canary, empty string, `HTTP 999: <canary>`,
   `Network error`, and a seed `sent` row. Inventory counts match
   the fixture classes exactly, and its output contains no canary
   and no stored value of any row.
2. **Mapping fixtures.** After the update: conforming rows
   unchanged, body-bearing rows exactly `HTTP <status>`, the rest
   exactly `Scrubbed`, no canary survives in either field, and
   `status`/`outcome`/`sent_at`/`finished_at`/provider ids/consent
   fields/seed rows are byte-identical to before.
3. **Idempotence and resume.** A second run changes zero rows; a
   run killed between batches and re-run reaches the same final
   counts as an uninterrupted run.
4. **Cutoff.** A non-conforming row created after the cutoff is
   untouched by the run and shows up in the follow-up inventory
   count.
5. **Gate equivalence.** Seed proof, follow-up eligibility, cap
   counts, and scoreboard counts are identical before and after on
   the fixture set.
6. **Backup drill.** The scoped export restores into a scratch
   database with matching row counts, and column-scoped rollback
   restores only the two fields.
7. **Guarded table.** With `outreach_leads` absent (non-production
   shape), the cleanup skips it cleanly and still scrubs the send
   log.

Guard tests on this document (this lane's
`tests/historical-error-scrub.test.ts`) pin the contract wording
only, including the count-only/no-values rule; they do not
substitute for the fixture tests above, and they prove nothing
about production rows.

## 10. Order and scope

1. CL runtime scrub implemented, deployed to production, and
   proven — or sending confirmed off with crons paused (section 6).
   Merging this spec is not that step, and this spec existing does
   not enable anything.
2. Count-only inventory (section 4). Zero non-conforming stops the
   cleanup here.
3. Backup/checkpoint (section 5), then Kyle's explicit approval
   naming counts and window (section 6).
4. Batched replace (section 6), verification (section 7), backup
   expiry, Sentry/log/n8n actions (section 8).
5. Fresh own-inbox seed after the scrub deploy, dry-run batch and
   scoreboard, then the separate `sending_enabled` decision.
   Test-company proof data is wiped before any outreach to people,
   per the standing rule — that wipe does not delete outreach
   send-log or consent records, and this cleanup does not do the
   wipe.

Out of scope, named so nobody claims coverage: transactional
`lib/email.ts` (Lane CB), AI provider bodies, Supabase auth email,
updating `growth_events` (inventory only here, section 1), the
retired desktop script `scripts/send-outreach.cjs` (it must stay
retired), and any history rewrite of the git repo. Until the
section 7 counts exist, the honest status is "historical cleanup
specified, not run" — and this spec alone is not even that.
