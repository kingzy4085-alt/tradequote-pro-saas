# Trial-email outcome visibility: schema + write-path spec

Lane BI. One migration (written, **not applied**), this spec, and a PGlite
test. This lane edits no route/lib code: not the trial-emails route, not
`lib/email.ts` (PR #109), not `lib/cron.ts` (PR #129), and not
`docs/trial-email-claim-semantics.md` (Lane BE, PR #143). The write-path
section below is a specification for the #109/#129 merge-time owners to
implement and pin with runtime tests; nothing here is implemented or proven
in production by this document.

Base: `release/v1` at `acb856d`. Production was still on an older build
when this was written (Vercel Hobby daily deployment limit; waiting it
out). No DB apply, no email sent, no secrets, no personal email/phone.
Kyle's complete-build checklist untouched.

## Why

Lane BE (PR #143) decided: a thrown/unknown trial-email send is kind
`uncertain`, `uncertain: true` — keep the claim, never auto-resend; release
only on provably pre-accept failure (`config`, `transient`, preparation).
The rehearsal fix at `73f5c4c` typed the thrown result `transient` and must
be flipped to `uncertain` at real merge; that is BE's spec, restated here
only because the outcome values below encode it.

BE flagged the operator-visibility gap this lane closes on paper: a kept
uncertain claim is indistinguishable from a successful send in
`trial_emails` today. The claim row is the sent marker and carries no
outcome, no attempt outcome time, and no provider message id. Run
summary/log surfacing (BE merge-spec items 4–5) covers the day it happens;
this schema makes stuck claims queryable afterwards.

## Schema reality on this base (cited)

- `supabase/migrations/20261101000200_trial_emails.sql` creates
  `public.trial_emails (company_id uuid not null references
  public.companies(id) on delete cascade, step text not null check
  (char_length(step) between 1 and 40), recipient text not null, sent_at
  timestamptz not null default now(), primary key (company_id, step))`,
  enables RLS, and revokes all from `anon, authenticated`. No policies are
  created. Note `sent_at` is stamped at claim insert, before the send — it
  is claim time, not proof of sending.
- `supabase/migrations/20261129214158_fix_trial_emails_schema.sql` re-adds
  `step`/`recipient` if missing, a unique index on `(company_id, step)`,
  and the company foreign key if missing. No outcome columns.
- `supabase/migrations/20261216100000_lock_email_opt_out_tables.sql`
  restates the server-only intent for `email_unsubscribes` /
  `outreach_suppressions` (revoke from `public, anon, authenticated`,
  explicit grant to `service_role`). It does not touch `trial_emails`,
  which therefore still relies on Supabase default privileges for
  `service_role` access.
- No other migration on this base mentions `trial_emails`, and no
  named-column grants on it exist in any migration (searched). The
  column-grant trap is still real in principle — a table-level `REVOKE`
  does not remove column-level privileges — and Lane BG's column-grant
  inventory was in flight when this was written, so the migration revokes
  column privileges defensively and asserts none remain, rather than
  assuming the inventory's result.
- Conclusion: the table is **service-role-only** (RLS on, no policies,
  client roles revoked; the service role bypasses RLS). The migration
  grants nothing to `anon`/`authenticated`, adds no policy, and gives
  `service_role` the explicit `select, insert, update, delete` grant its
  sibling table already has. PR #137's revokes (in flight) are not weakened
  by this; if #137 lands first, this migration's revokes/assertions are
  still correct on top of it.
- Current write shape (`app/api/cron/trial-emails/route.ts` on this base):
  upsert `{company_id, step, recipient}` with `ignoreDuplicates` on
  `(company_id, step)`; only the inserter sends; on failure it deletes the
  row. #109/#129 change the failure handling per BE, not the claim shape.

## Migration: `20261220190000_trial_email_outcome.sql`

Additive columns only; backward-compatible (code ignoring them keeps
working — a claim insert lands as `outcome='claimed'`, `attempt_count=1`;
release is still a delete). Guarded/idempotent; safe to run twice; the
backfill touches only rows whose `outcome` is still null, so a re-run never
overwrites a recorded outcome or reclassifies a live claim as legacy.
Ends with a fail-loud assertion (columns, backfill completeness, queue
index, RLS on, zero client-role table **and** column privileges) and
`notify pgrst, 'reload schema'`.

| Column | Type | Justification |
|---|---|---|
| `outcome` | `text not null default 'claimed'`, check in `claimed/sent/uncertain/failed/legacy_unknown` | The visibility BE asked for. Evidence-based equivalent of the suggested `sent/uncertain/released/failed`: `claimed` covers the in-flight/crash window (a stale claim must be operator-visible, not invisible), `legacy_unknown` is the honest backfill (below), and there is no `released` because release deletes the row — a kept `released` row would block, via the `(company_id, step)` primary key, the very retry the release exists to allow. Changing that is a claim-mechanism redesign, not a visibility lane. |
| `failure_kind` | `text null`, check in `config/transient/recipient/uncertain` | Mirrors #109's `SendResult` kinds exactly, so the row records the classified evidence, not a paraphrase. Distinguishes `failed`+`recipient` (kept for futility — fix the address) from `failed`+`config`/`transient` (provably unsent, release delete failed — safe for an operator to delete) and from `uncertain` (never auto-resend). BE: do not merge the recipient and uncertain reasons; this column is how they stay unmerged in data. Closed enum on purpose: **no free-text reason column**, because provider/runtime error text can echo the recipient address. |
| `provider_message_id` | `text null`, 1–320 chars, only on `sent` rows | Brevo's messageId when returned — the handle an operator uses to find the message in Brevo. Nullable because acceptance without a returned id is still `sent`; never downgrade a send for a missing id. Consistency check forbids an id on a non-`sent` row: an operator who later finds the id updates `outcome` and id together, so the row never claims evidence it hasn't resolved to. |
| `outcome_at` | `timestamptz null` | When the outcome last transitioned. Required by check constraint for `sent`/`uncertain`/`failed`; null for `claimed`/`legacy_unknown`, where the transition time is genuinely unknown. Backfill deliberately does **not** copy `sent_at` (claim time) into it — that would fabricate an outcome time. |
| `attempt_count` | `integer not null default 1`, check `>= 1` | Sends attempted under this claim row. Honest limitation: while release deletes the row, a released-then-retried step starts a fresh row at 1, so this counts attempts within one claim's life (e.g. a future in-run retry, or manual-release audit), not lifetime attempts per step. Backfilled as 1 (the floor: at least one attempt happened; the true count is unknowable). Kept because the operator queue should show it and because it is the column a future released-row design would need; do not read more into it than that. |

Backfill: every pre-existing row becomes `outcome='legacy_unknown'`,
`outcome_at=null`, `provider_message_id=null`, `failure_kind=null`,
`attempt_count=1`. **Not assumed sent.** A legacy row still blocks resend
(the row exists), which is the fail-safe direction; it is listed separately
from the uncertain queue so pre-migration history does not flood the
operator's actionable list. If an owner reports a missing/duplicate trial
email for a legacy step, investigate in Brevo like an uncertain row; do not
bulk-reclassify legacy rows to `sent` to tidy the table.

Index: partial `trial_emails_uncertain_queue_idx (sent_at, company_id,
step) where outcome in ('uncertain','claimed')` — the operator queue
(oldest claim first), staying tiny because resolved rows leave it. No index
on `provider_message_id`: the table is companies × steps; a reverse lookup
by message id is a trivial scan at that size.

### Operator queue query (spec; no UI in this lane)

```sql
-- Actionable: uncertain, plus claimed rows stale enough that the run that
-- claimed them is certainly over (crash window / outcome stamp never
-- landed). Never select recipient for display or logs.
select company_id, step, outcome, failure_kind, sent_at as claimed_at,
       outcome_at, attempt_count
  from public.trial_emails
 where outcome = 'uncertain'
    or (outcome = 'claimed' and sent_at < now() - interval '1 hour')
 order by sent_at;
```

`failed` rows are a separate, calmer list (`where outcome = 'failed'`):
`config`/`transient` ones are provably unsent and may be deleted by an
operator to re-enable the step; `recipient` ones wait for a human to fix
the address. `legacy_unknown` is report-only.

### Rollback

Additive columns; rollback is dropping what was added (data in the new
columns is lost — export uncertain/failed rows first if any exist):

```sql
drop index if exists public.trial_emails_uncertain_queue_idx;
alter table public.trial_emails
  drop column if exists outcome,
  drop column if exists failure_kind,
  drop column if exists provider_message_id,
  drop column if exists outcome_at,
  drop column if exists attempt_count;
notify pgrst, 'reload schema';
```

Rollback does not resurrect released claims or unblock kept ones; claim
semantics are unchanged in both directions. Rolling back after the
write-path below ships means the route must stop stamping outcomes first
(or its updates will error — fail-safe for double-send, noisy for the run).

## Write-path spec for the #109/#129 owners

Implements BE's decision matrix in data. The claim insert is unchanged
(upsert, `ignoreDuplicates`; loser counts already-sent and writes nothing).
Only the claim winner stamps outcomes, always scoped by
`(company_id, step)`, always via the service role. Every stamp sets
`outcome_at = now()` in the same update. If an outcome stamp itself fails,
log step/company/outcome (no recipient, no provider error text), count the
company failed, and move on: the row stays `claimed` and surfaces in the
stale-claimed queue. Never retry the send because a stamp failed.

| BE matrix row | Stamp (before any release delete) | Claim |
|---|---|---|
| Accepted `ok: true` | `outcome='sent'`, `provider_message_id` = Brevo messageId if returned else null, `failure_kind=null` | Keep |
| `config` / `transient` (provably pre-accept) | `outcome='failed'`, `failure_kind` = kind — then release (delete). Stamp first so that if the delete fails, the surviving row proves itself unsent (`failed`+`config`/`transient`) instead of looking uncertain | Release (delete) |
| `recipient` (refused outright) | `outcome='failed'`, `failure_kind='recipient'` | Keep (futility, not uncertainty) |
| Preparation throw, provably pre-send | No stamp needed if preparation moves before the claim (BE preferred). If preparation stays after the claim: stamp `failed`/`config`? No — preparation is not a #109 kind; stamp nothing, release, count failed. Do not invent a kind and do not classify it `uncertain` | Release (delete) |
| Thrown from `sendEmail`, stage unknown | `outcome='uncertain'`, `failure_kind='uncertain'` (BE: classify the catch result kind `uncertain`, `uncertain: true`; explicitly not the rehearsal `transient` typing at `73f5c4c`) | Keep, never auto-resend |
| Timeout / dropped connection / Brevo 5xx | `outcome='uncertain'`, `failure_kind='uncertain'` | Keep, never auto-resend |
| Process crash after claim | No stamp possible; row remains `claimed` and enters the queue once stale | Keep |
| Claim insert error / lost race | No row / winner's row; loser stamps nothing | — |
| Release delete fails | Row already stamped `failed`+kind by the stamp-first rule above; log plainly that it will not be retried automatically | Keep, operator may delete (provably unsent) |

`attempt_count`: leave at the default 1 while there is one send attempt per
claim. If a future change retries a send under the same claim row, increment
it in the same update that stamps the new outcome, and argue the retry
against BE's matrix in that PR.

MessageId capture: #109's `sendEmail` must surface Brevo's returned
messageId on the `ok: true` result (additive field; absent id stays null).
Never log the messageId together with a recipient address; the id alone in
the row is the operator handle.

### Surfacing without recipient addresses

- Cron summary: keep BE's additive `uncertain` count for the run, and add
  queue depth read after the batch (`uncertain` + stale `claimed` counts,
  numbers only) so a stuck claim keeps making runs report non-clean until
  an operator resolves it — not just on the day it happens. Counts only:
  no company list, no addresses, in the summary body.
- Status/digest summary (wherever operator status is surfaced, e.g. the
  #129/#136 status surface): same two counts plus `failed` count, labelled
  as trial-email claims needing review. Company/step detail belongs in the
  per-step log line (BE item 5) and the queue query, not in a digest.
- Logs: step, company id, kind, outcome stamped, claim kept/released,
  provider status where one exists. Never recipient, raw provider error,
  unsubscribe URL/token, or secrets (BE item 5 wins over any
  `result.error` log line).

### Manual release procedure (operator only, one row at a time)

Extends BE's procedure with the schema; BE's rules still govern.

1. Take the row from the queue query (company, step, claimed_at,
   outcome/failure_kind). For `failed`+`config`/`transient`: provably
   unsent — delete that one row, record the action (below), done. No Brevo
   check needed.
2. For `uncertain`, stale `claimed`, or `legacy_unknown`: check Brevo's
   dashboard/logs for the window around `claimed_at` to determine whether
   a message for that step was accepted. Do this in Brevo's tooling; never
   add recipient addresses to app logs or notes to make it easier.
3. Brevo shows acceptance: stamp the row `outcome='sent'`,
   `provider_message_id` = the id Brevo shows, `outcome_at=now()`,
   `failure_kind=null`. The claim was correct; now it also says so.
4. Brevo provably shows no acceptance (right account, right window, no
   message): delete exactly that one row, scoped by `(company_id, step)`.
   The next daily run retries the step if still due; if the trial has
   moved past the step, accept the lost step rather than forcing an
   out-of-sequence email.
5. Acceptance neither shown nor ruled out: keep the row, stamp nothing.
   Uncertainty resolves to keeping, every time.
6. Audit: record every manual action where operator actions are recorded —
   company id, step, prior outcome/failure_kind, evidence (Brevo messageId
   or the checked window), action taken, date. No recipient address in the
   record. Public support contact for owners reporting a missing/duplicate
   trial email is support@scopeiron.ca (async); no personal address or
   phone number belongs in this flow.
7. Never bulk-delete by age, never batch-release the queue, never
   auto-resend an uncertain step from a script, cron, or reaper. Manual,
   one row, with evidence, or not at all.

### Lane BA digest claim expiry exclusion

Digest claims are per-day; expiring yesterday's digest claim is natural.
Trial step claims are once-ever per step. Any generic claim-expiry/reaper
(Lane BA, migration `160000` in flight when BE and this were written) must
**exclude `trial_emails` entirely**, or at most expire rows whose recorded
outcome is provably not sent (`failed`+`config`/`transient`). It must never
expire `uncertain`, `claimed` (any age), `legacy_unknown`, `sent`, or
`failed`+`recipient` rows by age: age does not distinguish
crash-before-send from crash-after-accept, so expiring an old trial claim
is releasing an uncertain claim with extra steps (BE). If BA's mechanism is
table-generic, `trial_emails` goes on its explicit deny list, with a test.

### Retention / pruning

`trial_emails` rows are the once-ever guard; deleting a `sent` row
re-arms the step. So: no routine pruning of `sent`/`legacy_unknown` rows
while the company exists (company deletion already cascades). `uncertain`
rows are kept until an operator resolves them — they are the audit trail
for a possible lost/duplicate email. `failed` rows are kept until the
underlying cause is fixed and an operator deletes the row to re-enable the
step. Table size is companies × a handful of steps; there is no storage
reason to prune, and every prune is a double-send risk. If a future
retention policy is ever wanted, it needs its own decision arguing against
this paragraph, and it may only touch rows for companies whose trial ended
long ago **and** whose step can never become due again.

## Apply gate and proof owed

Written-not-applied queue at time of writing: `120000`, `130100`–`130500`,
`140000`, `150000`, `160000`, `170000`, `180000`, then this `190000`. Apply
only in queue order, only with **Kyle's explicit approval**, and only after
a backup. Applying this migration alone changes no behaviour (additive
columns, current code ignores them); the write-path stamps ship separately
with the #109/#129 merge, and BE's flip of the rehearsal `transient` typing
must land in that same merge.

Proof owed after apply + write-path deploy (none of it done by this lane):

1. Signed-in production check that the columns/index exist and existing
   rows read `legacy_unknown` (counts only; no recipient addresses in
   screenshots or logs).
2. Own-inbox trial step in a test company: row stamps `sent` with Brevo
   messageId; same-day rerun sends nothing and stamps nothing new.
3. Induced uncertain outcome **in a test company / own inbox only** (e.g.
   fake transport throw in a controlled run — never against a real owner):
   row stamps `uncertain`, claim kept, next run does not resend, queue
   query and summary counts show it; then resolve it by the manual
   procedure above and show the row stamped `sent` or deleted per evidence.
4. Induced `config` failure in the test company: row stamps
   `failed`+`config`, claim released, step retries after the config is
   restored.
5. Client-role denial spot-check: `anon`/`authenticated` cannot read the
   table (the PGlite test in this lane proves the schema; production proof
   is still owed after apply).
6. No checklist moves on the basis of this document or the migration file.
   Checklists move only on signed-in production proof.

## What this lane does not claim

- Not applied, not deployed, not proven in production. Production is still
  on the older build; nothing here is live.
- The write-path stamps, summary counts, and messageId surfacing are spec
  for the #109/#129 owners, not code in this lane.
- Outreach sending is a separate partition; nothing here authorizes or
  changes it, and trial-email outcome rules must not be copied onto
  outreach (or vice versa) without its own decision. Supabase auth email
  (confirmation/reset through Brevo SMTP) is untouched.
