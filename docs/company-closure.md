# Company closure / data deletion

How closing a company account works, what it deletes, what it deliberately keeps, and where the
edges are. Code: `app/api/account/close/route.ts` (order and gates), `lib/company-closure.ts`
(Stripe + stored files), `public.close_company` in
`supabase/migrations/20261113000140_company_logo_and_closure.sql` (the database delete), and the
Close panel in `app/(app)/settings/account/owner-tools.tsx`. Tests: `tests/company-closure.test.ts`
(database behaviour on PGlite as the real roles; Stripe and storage stubbed — no live calls).

## Gates

- **Owner only.** The route requires rank 5 and `close_company` re-checks rank 5 in the database.
  Admins, project managers and crew are refused before anything happens. A lapsed company can
  still close: closure is never gated on being able to write.
- **Typed confirmation.** The owner types the exact company name (capitals and spaces included)
  and ticks an acknowledgment that they have downloaded what they want to keep. The route checks
  the name before touching Stripe or storage; the database checks it again inside the delete.
- **No grace period.** Closure is immediate and cannot be undone. The panel says so, and says the
  data download holds records but **not** photos, attached files or the logo.

## Order, partial failure, retry

Every step is safe to run again; "try again" is always the retry, and each attempt makes progress.

1. Name check. A typo stops everything.
2. Attachment paths recorded in `record_attachments` are read. A read failure stops everything,
   before billing is touched.
3. **Billing stops.** Every not-yet-ended subscription on the company's Stripe customer is
   cancelled immediately (not at period end; time already paid is not refunded), plus the
   subscription on the company row if it belongs to that customer — never another customer's.
   Cancellation uses a stable idempotency key per company + subscription. A failure deletes
   nothing; if some subscriptions already ended, the error says how many, and a retry only
   cancels what is left (ended ones are skipped by the listing).
   Fail-closed cases that refuse closure outright (nothing deleted, owner sent to support):
   - Stripe is not connected on this server and the company has any Stripe customer or a
     subscription that may still bill. A row that says "canceled" is not proof: another live
     subscription can sit on the same customer, and only listing it proves otherwise. Only a
     company Stripe has never seen (no customer, no subscription) closes without Stripe.
   - The row shows an active/past-due subscription but carries no Stripe ids to cancel it by.
4. **Stored files** the owner may remove are removed from all three private buckets (below).
   If they could not all be checked — a folder would not list, or the time budget ran out —
   closure **stops** with a retry message instead of orphaning files nobody counted. Files
   storage protects are counted by bucket and reported, and closure proceeds: refusing would
   trap every company with a signed daily log.
5. `close_company` deletes the company row; foreign-key cascades delete every row it owns.
   If this fails after billing/files, the error says what already happened (subscription
   cancelled, N files removed) and the owner stays signed in to retry.
6. The owner is signed out. A sign-out failure is logged, not fatal.

A lost response (network error after the server finished) is the one ambiguous case: the panel
tells the owner to reload/sign in to check rather than claiming nothing closed. Closing again is
safe either way. Two tabs racing: Stripe cancellation is idempotent, file removal verifies
already-gone files against a fresh listing (except attachments, below), and the losing tab's
database delete is refused because its company membership is already gone.

## Stored files: all three buckets

| Bucket | Contents | Owner can remove at closure? |
| --- | --- | --- |
| `job-photos` | Daily-log and safety-record photos, `<company>/<module>/<record>/<file>` | Yes, except photos on signed/locked records, and except when the company has lapsed (`company_can_write()` is required by the delete policies) |
| `attachments` | Drawings/documents/site-vault files, `<company>/<module>/<record>/<file>` | Yes while the parent record exists and the company can write (owner rank clears every module's remove rank). Recorded paths are also read from `record_attachments` and attempted even when the storage listing cannot see them |
| `company-logos` | The logo, `<company>/<file>` | Yes, except when the company has lapsed |

`COMPANY_FILE_BUCKETS` in `lib/company-closure.ts` is the registry; a test checks it against
every bucket the migrations create, so adding a bucket without adding it there fails the suite.

**Left-behind files.** Protected files stay in storage after the company row is gone. Nobody
signed in can list or open them (every storage policy keys off the caller's company), but:

- a signed link issued before closure is a bearer link and keeps working until it expires
  (job photos and logo: 10 minutes; attachments: 5 minutes), and
- only the service key can delete them for good. The route logs the left paths by bucket
  (`Closed company <id>: N stored files could not be removed`) for whoever does that sweep,
  and the owner is told the count and to ask support.

**Known blind spot (attachments).** The attachments read policy only shows a file while its
parent record exists. An orphaned attachment whose parent record was deleted, with no
`record_attachments` row, is invisible to the owner: it cannot be listed, counted or removed at
closure, and `files_checked` cannot see it. Recorded files are covered by the database path
read above. Closing this hole needs a storage-policy change or a service-role sweep — outside
this lane's partition; flagged for integration. The same applies to deleting left-behind files
generally: a service-role cleanup job (list `<company id>/` in all three buckets for companies
that no longer exist) would finish what closure cannot.

## Database rows

`close_company` deletes the company; cascades remove every company-owned row — the closure test
enumerates **every** public table with a `company_id` column (50+) against a seeded company and
asserts zero rows remain, signed/approved records included, and that another company is
untouched row for row. That includes team membership (`company_users`), pending invitations,
client proposal share links (`proposal_shares` — shared links stop working) with their reminders
(`proposal_follow_ups`) and the clients who stopped them (`proposal_reminder_opt_outs`), alerts, AI usage,
automation state, trial-email claims and counters.

Deliberately **kept**, and why:

- **Auth logins** (`auth.users`). People lose company access but keep their login and can start
  or join another company. Deleting a login is a separate, per-person action.
- **`email_unsubscribes`** (email + scope). Suppression must survive account deletion or the
  person could be emailed again — CASL requires honouring unsubscribe; keeping the minimum
  (the address and scope) is the lawful basis for retaining it. The panel tells the owner
  unsubscribe choices are kept.
- **`growth_events`** (funnel counts; `company_id` has no foreign key by design so counts
  survive closure). Rows can carry trade/province/campaign and, for lead/unsubscribe/
  suppression events, an email address in `data`. This is retention beyond the company record
  and should be reviewed against the privacy policy — flagged, not changed here (growth lane).
- **`outreach_send_log` / outreach leads / suppressions.** Prospect records, not company data;
  the send log is the CASL consent/audit record and is retained on that basis. Closing a
  customer company does not touch it.
- **`stripe_events`** (event id + type only, pruned after 90 days) and **`rate_limits`**
  (expiring keys) hold no company record content.
- **Stripe itself.** Cancelling stops billing; the Stripe customer, invoices and payment
  history remain in Stripe under its retention, as financial records. Closure does not delete
  the Stripe customer.
- **Backups / provider logs.** Database backups and platform logs age out on the providers'
  schedules; closure does not purge them. Anything the privacy policy promises about deletion
  timelines should match that.

## Job photos: bytes and links

Photos upload from the browser straight to storage, so there is no server byte check. What
exists: the bucket limits size (10 MB) and declared type (JPEG/PNG/WEBP/HEIC), storage policies
gate the folder by company, record state and `company_can_write()`, and the two editors
(daily-log, record) now sniff the first bytes (`sniffJobPhotoType` in `lib/daily-log.ts`) and
store the file under the sniffed type/extension, refusing mislabelled files (e.g. HTML or an
MP4 named `.jpg`) and anything over 10 MB before upload. That stops accidents and mislabelling;
a signed-in user calling storage directly with their own session can still declare a false type
for their own company's folder. A true server-side check means uploading through an API route
(bandwidth + a new route) or a storage-side validator — flagged for integration, and to be
reconciled with the attachments lane's file-head check when that lands.

Signed photo links last **10 minutes** (`JOB_PHOTO_LINK_SECONDS`) at all three call sites
(daily-log editor, record editor, print view) — previously an hour. A leaked or pre-closure
link therefore dies quickly; editors fetch fresh links for photos they are not already showing.

## Proof owed

Throwaway test company only, after merge and deploy — never a real company: create a company
with a signed daily log with a photo, an attachment, a logo and (test-mode) subscription; close
it from Settings → Account; confirm billing cancelled, records/share link/team access gone,
files removed except the signed log's photo, the left count reported, and the support log line
present. Repeat once with a lapsed company to confirm files are reported left, not silently
kept.
