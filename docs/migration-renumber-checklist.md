# Migration renumber checklist — `20261220170000` → `20261220200000` (Option C)

Lane CI, 2026-12-20. Base: `release/v1` @ `acb856d`. Production is still on
the older build (`6d8587f`, Vercel Hobby daily deployment limit; Kyle is
waiting it out). **This checklist renumbers nothing, applies nothing, merges
nothing, and authorizes nothing.** It is the step-by-step for executing
Option C from Lane BT's decision pack (`docs/migration-apply-tooling.md`,
compiled locally, push approval expired, 13/13 local — re-read it once it
lands) **if and only if Kyle chooses it**. Until Kyle decides, no step below
starts.

## Why a renumber is even on the table

The recommended apply order for the written-not-applied queue is timestamp
order with exactly one move: `20261220170000` (PUBLIC / default-privilege
hardening, PR #140 @ `883afb0`, open, unmerged) goes **last**, after
`20261220180000` (#141) and the still-pending `20261220190000` (no PR for it
existed when this was compiled; open PRs topped out at #150). It revokes
PUBLIC on **existing** objects and sets fail-closed default privileges only
for objects created **after** it, so applied at its timestamp position its
sweep would miss whatever `180000`/`190000` create. But every
filename-ordered tool (`supabase db push`, `supabase/config.toml` leaves
`[db.migrations] enabled = true`, `schema_paths = []`) applies `170000`
before `180000`/`190000`. Filename order and recommended order disagree;
someone has to reconcile them deliberately, before the apply window.

## The options (Lane BT's pack is the authority; this is the short form)

- **Option A — manual apply in recommended order, then repair history.**
  Paste each file in the SQL editor in order, then
  `supabase migration repair --status applied <version>` per file. Variant
  **A2**: staged `db push` for everything else, final dry-run-reviewed
  `db push --include-all` with `170000` as the only unrecorded file. Order
  honoured by hand; history hand-maintained (paste) or forced in (A2).
  Fallback if Kyle declines renumbering: A2, not paste-and-repair.
- **Option B — `supabase db push` in filename order, as-is.** History
  perfect, order violated at exactly the row the order exists for; the
  existing-object sweep misses `180000`/`190000` objects and a follow-up
  sweep is owed. **Not recommended** while all queue files co-exist in
  `supabase/migrations/`.
- **Option C — renumber `170000` to `20261220200000` before it is applied
  anywhere. Recommended, conditional.** Filename order then equals
  recommended order, history records one version once in order, no paste,
  no repair, no `--include-all`, and future replays (fresh project, preview
  branch, disaster rebuild) get the hardening last without knowing this
  checklist exists. The condition is the hard guard below.
- **Option D — split `170000`** into a defaults-only migration early and an
  existing-object revoke sweep last. Honours the order in effect, but both
  halves need new PGlite rehearsal (the current idempotent-x2 proof covers
  the combined file, not the halves or the seam), two approvals, two
  order-sensitive rollbacks, and `190000`'s unknown objects re-checked
  against defaults landing before them. Only on an explicit
  defaults-urgency call from Kyle.

**Decision owed from Kyle**, before the apply window and ideally before the
migration PRs merge into one directory: approve Option C (recommended), or
choose A2, or choose D. No decision means no renumber, no apply of the
hardening row, and no bulk `db push` whose dry-run list includes the
hardening file out of order — that dry-run list is a stop, not a surprise
to push through.

## The hard guard: never renumber an applied migration

**Never rename or renumber a migration that has been applied anywhere** —
not production, not a preview/staging project anyone will push to again,
not a shared branch database. If `20261220170000` exists in any
`supabase_migrations.schema_migrations` history that will ever be pushed to
again, Option C is dead: the old version would sit in history with no
matching local file and the new file would look unapplied, inviting a
double-apply. Stop, and fall back to A2 or D with Kyle's decision. This
guard has no exceptions and no "it was only applied once, carefully"
carve-out. The renumber option exists **only while `170000` is applied
nowhere**, and proving that is Phase 1, not an assumption.

## Phase 0 — decision gate

- [ ] Kyle explicitly approves renumbering `20261220170000` →
  `20261220200000` in PR #140. Renumber approval is its own decision: it
  changes a named migration's identity. It is **not** apply approval, and
  general build approval is not renumber approval.
- [ ] Record the decision (date, option chosen) in the #140 checkpoint
  comment, so the next lane does not re-litigate or half-execute it.
- [ ] Re-read #140's body and head before touching anything. This checklist
  cites #140 @ `883afb0` (base `release/v1` @ `acb856d`, exactly 3 files:
  the migration, `docs/public-privilege-hardening.md`,
  `tests/public-privilege-hardening.test.ts`). If the head has moved,
  re-derive the reference list in Phase 2 from the new head first.

## Phase 1 — history proof: applied nowhere, no collision, queue tail known

All read-only. Save every output with the checkpoint record.

- [ ] `supabase migration list --linked` against production; save the
  output. `20261220170000` must be absent from the remote/history column.
  Any appearance = hard-guard stop (above).
- [ ] Belt-and-braces read-only history check in the SQL editor, output
  saved:

  ```sql
  select version, name
    from supabase_migrations.schema_migrations
   where version in ('20261220170000', '20261220200000');
  ```

  Expected: **zero rows**. A `20261220170000` row means applied — stop. A
  `20261220200000` row means the target version is taken — stop and pick a
  new target with Kyle, do not improvise one.
- [ ] Ask, don't assume, about every other database anyone might push to
  again: Supabase preview branches, staging projects, a second linked
  project. Each one either confirms `170000` was never applied there or
  Option C stops. "Probably not" is not proof.
- [ ] Confirm the target filename is free in the repo and in every open
  migration PR: no existing `20261220200000_*` file anywhere in the queue.
- [ ] Re-check the queue tail at renumber time: has `20261220190000`
  landed, and has any new object-creating migration appeared with a
  timestamp after `20261220200000`? If yes, the disagreement this
  renumber fixes has already returned — stop and reopen the decision
  (move the hardening row again pre-apply with the same approval, or
  choose A2/D). New object-creating migrations written before the apply
  window must either sort before `200000` or reopen this decision;
  that is process discipline, not tooling.
- [ ] Confirm `supabase/migrations/` on `release/v1` still ends at
  `20261220060000_fleet_service_alerts.sql` (true at `acb856d`), i.e. the
  hardening file still lives only on the #140 branch and has not merged
  under its old name. If it has merged but not applied, the renumber is
  still legal but must be its own reviewed PR, not a drive-by.

## Phase 2 — reference search: every `170000` site, named

Run these on the #140 branch (and again after the rename; see Phase 4):

```bash
git grep -n '20261220170000'
git grep -n '170000'
git grep -n 'public_privilege_hardening'
git grep -n 'public-privilege-hardening'
```

Known sites at #140 @ `883afb0` — each must be updated or explicitly
accounted for; a stale `170000` reference anywhere after the rename is a
stop:

- [ ] `supabase/migrations/20261220170000_public_privilege_hardening.sql` —
  the filename itself (the rename).
- [ ] `docs/public-privilege-hardening.md` line 3 — the
  `Migration: supabase/migrations/20261220170000_…` header.
- [ ] `docs/public-privilege-hardening.md` apply-order section (~line 155)
  — "then this `…170000` last", and the queue list around it, which must
  also gain `…180000` (#141) and `…190000` (pending) so the doc stops
  describing Lane BB's shorter queue as the whole queue.
- [ ] `docs/public-privilege-hardening.md` default-privileges row (~line
  71) — "Queued migrations 120000–160000 are unaffected … this runs after
  them" must be reworded for the full queue through `190000`.
- [ ] `tests/public-privilege-hardening.test.ts` line 1 — header comment
  naming `(20261220170000)`.
- [ ] `tests/public-privilege-hardening.test.ts` line 12 — the
  `const MIGRATION = '20261220170000_public_privilege_hardening.sql'`
  constant the rehearsal loads by. Miss this and the test fails loud
  (good), but the rename commit must not ship red.
- [ ] `tests/public-privilege-hardening.test.ts` line 91 — the
  `describe('20261220170000_public_privilege_hardening', …)` label.
- [ ] **Not** renamed: the SQL body's internal NOTICE/exception prefixes
  (`public_privilege_hardening: …`), the doc filename
  `docs/public-privilege-hardening.md`, and the test filename. They carry
  no timestamp; renaming them is churn that breaks other citations.
- [ ] Outside #140: Lane BK's queue manifest (`docs/migration-queue.md`,
  compiled locally on `lane/allday-migration-queue`, push approval
  expired) and Lane BT's `docs/migration-apply-tooling.md` (local, 13/13,
  push expired) both cite `170000` throughout. Whichever lands second
  updates to `20261220200000`; neither may land still saying `170000`
  after the renumber. Same for any proof-batch doc that cites the row.
- [ ] PR #140's title/body and checkpoint comment: update the named
  timestamp and apply-order line so nobody approves applying a version
  that no longer exists. Historical mentions ("renumbered from
  `20261220170000` on <date>, Kyle-approved, applied nowhere at the
  time") are the only `170000` strings allowed to survive, and they must
  read as history, not as a live version.

## Phase 3 — owner update: the rename itself

- [ ] **The #140 owner does the rename in #140** (Lane BB's branch,
  `lane/allday-public-privilege-hardening`), not a drive-by in another
  lane, so SQL, doc, and test move together in one reviewable commit.
  This checklist's lane does not rename anything.
- [ ] `git mv supabase/migrations/20261220170000_public_privilege_hardening.sql supabase/migrations/20261220200000_public_privilege_hardening.sql`
  plus the Phase 2 reference updates, in the same commit.
- [ ] **No SQL content change.** The migration body must be byte-identical
  before and after: prove it with the rename-aware diff
  (`git diff --find-renames` shows a pure rename for the `.sql` file, or
  compare `git hash-object` of old and new paths — same blob). Any SQL
  edit riding along with the renumber is a separate change needing its
  own review; do not bundle it.
- [ ] Status wording stays honest after the rename: the doc and SQL header
  still say written, NOT APPLIED, merging applies nothing. Renumbering is
  not applying and must not read as progress toward applied.

## Phase 4 — db:check and rehearsal proof

- [ ] `npm run db:check` — passes with the new filename. Know its limits:
  `scripts/check-migrations.ts` only fails on a duplicate 14-digit version
  prefix or a malformed `<14-digit version>_<name>.sql` name. It does not
  check apply order, history, or content, so a green `db:check` proves
  the name is unique and well-formed and nothing more.
- [ ] Re-run the affected rehearsal: `tests/public-privilege-hardening.test.ts`
  (8/8 at #140's head: drift removal, anon/authenticated denied incl.
  TRUNCATE, service_role + portal preserved, unknown PUBLIC-only function
  left alone, future objects fail closed, idempotent x2).
- [ ] Re-run the neighbours that boot all migrations including this one:
  `tests/rls.test.ts` + `tests/portal.test.ts` (65/65 at #140's head),
  plus `npm run typecheck`. Per Kyle's test strategy this is affected
  tests per module, not the complete suite.
- [ ] Re-run the Phase 2 greps on the renamed branch. Expected: zero live
  `20261220170000` / `…170000` references; only explicitly historical
  mentions remain. Anything else is a stop.
- [ ] Filename-order proof: list `supabase/migrations/` as it will exist
  once the queue PRs merge and confirm sorted order now ends
  `…180000`, `…190000`, `20261220200000` — hardening last by construction,
  no manifest needed to know it.

## Phase 5 — history and apply proof (separate approval, later)

The renumber does not authorize any of this; it only makes it possible
without ledger surgery.

- [ ] Apply approval is still per-migration and now names the **new**
  timestamp: Kyle explicitly approves applying `20261220200000`, after
  seeing #140's pre-apply read-only checks 1–5 output (check 3,
  PUBLIC-only functions, empty or every row explained) and confirming a
  fresh production backup/snapshot with its timestamp recorded. Approval
  given earlier for `170000` does not transfer to `200000` by default —
  Kyle re-names it.
- [ ] Every `supabase db push` is preceded by a reviewed `--dry-run`
  whose list contains only the approved timestamps, in order, hardening
  last (`CLAUDE.md` rule: never `db push --linked` without an immediately
  preceding reviewed dry-run; stop if local and remote history diverge
  unexpectedly). A dry-run list that surprises anyone stops the session.
- [ ] `supabase migration list --linked` output saved before the first
  apply and after each apply, with production SHA and live deployment SHA
  in the checkpoint record. After the hardening apply, history shows
  `20261220200000` recorded once, in order, and no `20261220170000` row
  anywhere.
- [ ] No `supabase migration repair` is needed under Option C. If anyone
  reaches for repair during this queue, that is a sign the plan has
  changed — stop and re-decide; repair writes production history and is
  never a silent cleanup step.
- [ ] After applying: re-run #140's checks 1–3 and 5 (expect 1–3 empty, 5
  unchanged), then signed-in production proof (signed-out portal share
  link, a tenant module, cron/automation health) before any checklist
  item moves. Sequencing around the window is unchanged: merge lanes →
  production deploy → signed-in proof → wipe test data → own-inbox seed,
  sending still off.

## Rollback

- **Before any apply (renumber only):** rollback is reverting the rename
  commit in #140 — legal **only** while the migration is still applied
  nowhere under either name. Re-run Phase 1's history proof before
  reverting; if `20261220200000` has been applied anywhere, renaming back
  is exactly the applied-migration renumber the hard guard forbids.
- **After apply:** rollback is #140's documented rollback, unchanged by
  the renumber — default privileges restored per its SQL (including the
  global `grant execute on functions to public` built-in, and the
  `supabase_admin` variant if that role was hardened); existing-object
  PUBLIC grants restored only object-by-object from the saved pre-apply
  check output, never a blanket `grant all … to public`. The version in
  history is `20261220200000`; rollback docs and any
  `migration repair --status reverted` bookkeeping must say so, and repair
  needs the same named approval as the apply it undoes.
- **Discovered mid-window that `170000` was applied somewhere after all:**
  stop the session. Do not rename anything further, do not repair history
  to make it look clean, and do not push through. The queue stays exactly
  where it stopped until Kyle chooses A2/D/a follow-up sweep with the
  real history in hand.

## Stop criteria (any one halts the renumber)

- Kyle has not explicitly approved the renumber, or approved a different
  option.
- `20261220170000` appears in any migration history, or applied-nowhere
  cannot be proven for some database that will be pushed to again.
- `20261220200000` is already taken, in history or in the queue.
- A new object-creating migration sorts after `20261220200000`.
- #140's head has moved and the Phase 2 reference list has not been
  re-derived from it.
- The rename diff touches SQL content, or a live `170000` reference
  survives the Phase 4 greps.
- `db:check`, the hardening rehearsal, or the rls/portal neighbours fail
  after the rename.

## Honesty notes

- Compiled 2026-12-20 from PR #140's body, files, and checkpoint comment
  (@ `883afb0`, open, unmerged, base `release/v1` @ `acb856d`, production
  live `6d8587f`), Lane BT's local decision pack (13/13, push approval
  expired — options and recommendation cited from it), and Lane BK's
  local queue manifest (push approval expired). If #140's head moves or
  BT/BK land with different wording, re-read them before acting on this
  checklist.
- `20261220190000` remains pending-PR; nothing here describes its SQL.
  Its position before `20261220200000` is the brief-confirmed queue order,
  to be re-confirmed in Phase 1 when it lands.
- No production database was connected to or written for this checklist,
  no migration was applied or renumbered, nothing was merged, and no
  email was sent. Public contact remains support@scopeiron.ca; no
  personal email or phone appears in this document.
