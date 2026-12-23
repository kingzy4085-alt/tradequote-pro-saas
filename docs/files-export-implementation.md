# Files-inclusive company export — implementation checklist (docs + guard only)

Status: **checklist only — nothing here is built**. This lane writes no app
code, applies no migration, touches no database, storage, or email, and
deletes nothing. It turns the lane BS design into an ordered, checkable
build plan for the lane that eventually implements it.

Base: `release/v1` @ `acb856d`. Production (`6d8587f`) was not read and is
behind that tip (Vercel daily deployment limit). **Merge nothing** until the
limit clears, the prerequisites in §2 land, and signed-in proof (§12) is
done. Guard: `tests/files-export-implementation.test.ts`.

The design being implemented is lane BS, `docs/files-export-spec.md`
(489 lines, guard 14 tests) — written locally, **its push approval expired**,
so it is not on `release/v1` at this base. Every bundle rule below (zip +
manifest + checksums, streamed parts, owner rank 5, closure verified-or-
waiver, attachments blind spot) is BS's; this checklist adds only the
build order, the dependency/memory/timeout decisions, and the test
fixtures. If BS lands with changes, re-validate this checklist against the
landed text before building — do not build from memory of it.

## 1. Evidence at base — what the implementer starts from

- [ ] Re-confirm each citation at the then-current tip before writing code;
      several are expected to move when PR #108 / #134 land (§2).
- Export route: `app/api/account/export/route.ts` (47 lines) —
      `requireApi({ minRank: 5 })`, `dynamic = 'force-dynamic'`,
      `maxDuration = 60`, `Cache-Control: no-store`, `nosniff`. It streams
      the response in 64 KiB chunks (`streamOf`, `CHUNK_BYTES`) **after**
      `JSON.stringify` has built the whole export as one string in memory.
      Chunking the response is not streaming the build; the bundle must fix
      both halves.
- Export builder: `lib/company-export.ts` (157 lines) — `EXPORT_VERSION = 1`,
      notes state photos/logo are not inside, `record_attachments` rows
      exported (the file list travels, the bytes do not),
      `buildCompanyExport` fails whole on any unreadable table,
      `readAllRows` pages at `EXPORT_PAGE_SIZE = 1000`, tables read
      `inBatches(..., 6, ...)`. `exportFileName` is the slug + date
      convention the bundle name reuses.
- Gate: `lib/api.ts` `requireApi` — `minRank` without `write` means a
      lapsed company still reads (402 only when `write` is set). Rank 5 is
      `owner` in `lib/roles.ts` (`ROLE_RANK`); admin is 4. The bundle route
      copies this gate exactly; no new auth path.
- Storage libs, the only shapes the inventory may assume:
  - `lib/attachments.ts` — `ATTACHMENTS_BUCKET = 'attachments'`,
    `MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024`, `MAX_ATTACHMENTS_PER_RECORD
    = 100`, modules `drawings` / `documents` / `site-vault`,
    `cleanFileName` (one line, no folders, ≤200 chars, extension kept),
    `attachmentFolder` / `attachmentPath` (`<company>/<module>/<record>/
    <uuid>.<ext>`), `ATTACHMENT_LINK_SECONDS = 300`,
    `attachmentUploadUrl` (the `/storage/v1/object/<bucket>/<path>` URL
    shape), `recordFilePaths` (rows ∪ folder listing, `list(..., { limit:
    1000 })`).
  - `lib/daily-log.ts` — `JOB_PHOTOS_BUCKET = 'job-photos'`,
    `MAX_PHOTOS = 50`, `photoFolder` = `<company>/daily-logs/<log id>/`.
  - `lib/records.ts` — `recordPhotoFolder` = `<company>/<slug>/<record id>/`
    (tailgate / safety / LOTO), `isRecordPhotoPath`, signatures /
    `reopen_log` / `signed_at` state for the signed-evidence flag.
  - `lib/company-logo.ts` — `COMPANY_LOGOS_BUCKET = 'company-logos'`,
    `MAX_LOGO_BYTES = 1 MiB`, `LOGO_URL_SECONDS = 600`, `isLogoPath`;
    current logo named by `companies.logo_path`.
  - Exactly three buckets in the migrations
    (`20261101000100_job_photos_storage.sql`,
    `20261113000130_attachments.sql`,
    `20261113000140_company_logo_and_closure.sql`), all private, all keyed
    `<company id>/...`. **No `takeoffs` bucket exists**; do not invent one.
- Closure today: `lib/company-closure.ts` — `COMPANY_FILE_BUCKETS =
  [JOB_PHOTOS_BUCKET, COMPANY_LOGOS_BUCKET]` (attachments missing at base;
  PR #134 adds it). `listCompanyFiles` is **not exported**: paged listing
  (`LIST_PAGE = 1000`, `LIST_AT_ONCE = 8` folders), deadline-bounded
  (default 20 s in `removeCompanyFiles`), `complete: false` on any folder
  error or deadline. The export inventory needs the same listing with the
  same completeness semantics — extract/share it, never fork a second
  lister that can disagree with closure.
- Signed URLs today are for viewing, and stay that way:
  `createSignedUrl` in `app/api/attachments/[module]/[id]/[file]/route.ts`
  (300 s), `app/api/company/logo/route.ts` and `lib/print.tsx` (600 s),
  `createSignedUrls(..., 3600)` for job photos in the daily-log editor and
  print page. **No signed URL is ever minted by, stored in, or needed for
  the export** (§9).
- Client today: `ExportPanel` in
  `app/(app)/settings/account/owner-tools.tsx` does `fetch` + `res.blob()`
  — the whole file held in browser memory. Fine for JSON, wrong for a
  200 MiB part (§6). `ClosePanel` in the same file has no export step yet.
- Test doubles today: `tests/helpers/fake-supabase.ts` storage stub
  implements only `remove`. There is no list/download fixture; §11 builds
  one. `tests/company-export.test.ts` is the pattern for owner/lapsed/
  other-company route tests (PGlite + seeded companies).
- Dependencies today: `package.json` has **no zip library** (no archiver,
  jszip, fflate, yazl, adm-zip, unzipper) and no streaming helper.
  Runtime is Node `>=22.18.0 <23` (`engines`, `.nvmrc` = 22).
  `node:crypto` `createHash('sha256')` is already used in `lib/portal.ts`,
  `lib/rate-limit.ts`, `lib/growth-events.ts` — checksums need nothing new.

## 2. Prerequisites and sequencing — do not start the build early

- [ ] Lane BS spec merged (or explicitly superseded); this checklist
      re-validated against the landed spec text.
- [ ] PR #108 (export v2: `token_hash` removed, `exported_by: "company
      owner"`, `omitted_tables`, honest notes) merged — the bundle wraps
      the v2 JSON unchanged; building on v1 would bundle the token hash
      BS/#108 remove.
- [ ] PR #134 (closure: `attachments` in `COMPANY_FILE_BUCKETS`, export
      acknowledgment, honest close copy) merged, so export inventory and
      closure deletion share one bucket registry.
- [ ] Kyle decisions recorded (BS §11; defaults hold until he says
      otherwise): part caps **200 MiB / 1,000 files**, no total cap;
      fail-whole only (no PARTIAL bundle); closure waiver allowed as a
      separate logged acknowledgment; same-session owner (no re-auth);
      original bytes only (no EXIF-stripped copy); no zip encryption;
      streamed parts, no async stored bundle; attachments blind spot
      accepted and stated, not silently closed with a service key.
- [ ] Vercel deployment limit cleared and production caught up to
      `release/v1`, so §12 proof can run on the real site. Building in git
      before that is fine; claiming done is not.
- [ ] Until the bundle ships and is proven, closure copy keeps saying the
      download excludes photos, attached files, and logo, and **no
      export-then-delete path for files is offered**. This checklist does
      not change that sentence.

## 3. Build partition — seams, in order, each landing with its tests

Suggested files (confirm names against merged #108/#134 code; keep the
inventory beside the export builder, the route beside the JSON route):

- [ ] Step 1 — inventory + manifest model: `lib/company-files-export.ts`
      (inventory union, reconciliation, part assignment, manifest builder)
      + unit tests. No route, no UI. Pure given a storage/DB reader
      interface, so fixtures (§11) need no network.
- [ ] Step 2 — streaming zip writer: `lib/zip-stream.ts` (§5) + round-trip
      tests. No app wiring.
- [ ] Step 3 — bundle route: `app/api/account/export/files/route.ts`
      (inventory preview + part download, §6/§8/§9) + route tests.
- [ ] Step 4 — owner UI: inventory/parts/download in `owner-tools.tsx`
      (§10) + copy tests.
- [ ] Step 5 — closure sequencing: close panel offers bundle, blocks on
      verified-or-waiver (§10) + closure tests. **No delete before export
      verified or waived** is asserted here, not assumed.
- [ ] Each step: affected tests only, typecheck, checkpoint commit; one
      final full suite + end-to-end when all five land. No step merges a
      half-wired export that owners can reach before step 5's closure
      honesty is in place — gate the UI entry until then if steps land
      separately.

## 4. Inventory — the union, reconciled, fail whole

- [ ] Four sources, read as the signed-in owner so row/storage security
      decides: `record_attachments` rows; `photos` arrays on daily logs and
      safety records; `companies.logo_path`; storage listing under
      `<company id>/` in all three buckets (shared `listCompanyFiles`
      semantics from `lib/company-closure.ts`: `LIST_PAGE = 1000` paging,
      bounded folder concurrency, deadline, `complete` flag).
- [ ] Every path validated under the owner's `<company id>/` prefix and
      against its bucket's shape (`storedExtension`, `isRecordPhotoPath`,
      `isLogoPath`); a path outside the prefix **aborts the export** — it
      is never skipped quietly and never fetched.
- [ ] Recorded-but-missing/unreadable → fail whole, no bundle, retry copy.
      Incomplete listing (folder error or deadline) → fail whole. Same
      rule as the JSON export and #134 closure; one inventory feeds
      export, preview, and closure counts so they cannot disagree.
- [ ] Listed-but-unrecorded (job-photos / company-logos) → bytes included,
      listed in manifest `unrecorded_found`, record marked unknown.
- [ ] **Attachments blind spot stated, not papered over**: an unrecorded
      attachment (parent record deleted, no `record_attachments` row) is
      invisible to the owner under the attachments read policy, so the
      manifest `notes` and the UI say files whose record was deleted
      before export may not be included. Never claim "every file".
      Closing the hole is a separate storage-policy lane; **no service-role
      read inside the owner export**, ever (`createSupabaseAdminClient` in
      `lib/supabase/server.ts` is not imported by export code — grep-gated
      in §11).
- [ ] Duplicate references bundle once, all references recorded in the
      manifest. Deterministic order: sorted `files/...` zip paths, so part
      assignment (§8) and re-runs are stable.
- [ ] Signed evidence flagged during inventory, not filtered: photos on
      signed daily logs and tailgate/safety/LOTO records with signatures
      or a reopen log get `signed_evidence: true` + `signed_at`.
- [ ] Snapshot frozen at export start; a file added mid-export is absent
      (manifest `exported_at` says as of when), a file changed/deleted
      mid-export fails the part on size/hash mismatch (§7).

## 5. Streaming zip writer — $0, existing runtime only

Decision to record before coding: **no new dependency**. `package.json`
has no zip library today and none is needed:

- [ ] Writer built on Node built-ins only: stored entries (method 0) for
      photos/attachments/logo (already compressed; original bytes, no
      recompression), `node:zlib` `createDeflateRaw` (method 8) for
      `company-data.json`, `manifest.json`, `README.txt`,
      `checksums.sha256`. SHA-256 via `node:crypto` `createHash` (already
      the codebase pattern). CRC-32 via `node:zlib` `crc32` if present in
      the pinned Node 22 runtime — verify at build time, else a small
      table implementation in the writer; either way pinned by test
      vectors (§11).
- [ ] Rejected, with reasons recorded in the implementing PR: `jszip`
      (builds the archive in memory — defeats streaming), `archiver`
      (heavy, stream plumbing the writer does anyway), `fflate`/`yazl`
      (fine libraries, but a new supply-chain surface for ~200 lines of
      format code the caps below make simple). Adding any zip dependency
      later must update this checklist and its guard in the same PR —
      the guard asserts `package.json` still has none.
- [ ] Streaming format details, all required:
  - Local file header per entry with general-purpose bit 3 (data
    descriptor) set, because CRC/sizes are unknown until the entry has
    streamed; descriptor after the data; central directory at the end
    from the in-memory entry table (≤1,002 entries per part — trivial).
  - **No ZIP64 needed, by construction**: part caps (§8) bound a part to
    ≤200 MiB and ≤1,000 files (+3 bundle entries), far under the 4 GiB /
    65,535-entry classic limits. The writer asserts both bounds and
    fails rather than emitting a corrupt archive if a caller exceeds
    them. If caps are ever raised past classic limits, ZIP64 becomes a
    deliberate, tested change — not an accident.
  - UTF-8 filename flag (bit 11) set; entry names derived via
    `cleanFileName` rules, never raw user input: no absolute paths, no
    `..`, no backslashes, no leading dot; collisions get deterministic
    `-2`, `-3` suffixes with originals preserved in the manifest.
  - Fixed DOS timestamp per export (from `exported_at`) so identical
    inventory produces identical entry headers; no per-file mtime
    invented from storage metadata that may not exist.
  - Backpressure honoured end to end: the writer is an async generator /
    `ReadableStream` pull source; a slow client pauses storage reads.
    Nothing accumulates beyond one bounded chunk (≤64 KiB, matching the
    existing route's `CHUNK_BYTES`) plus the entry table.
- [ ] Entry order inside a part: `files/...` in sorted order first, then
      `company-data.json` (part 1 only), then `manifest.json`, then
      `checksums.sha256` **last** — because the manifest carries each
      file's SHA-256 computed while streaming (§7), it cannot be written
      first without a second storage read of every file (double egress,
      double time; rejected). BS requires sorted `files/...` order, not
      manifest-first, so this is compliant.
- [ ] Abort cleanliness: client disconnect or mid-part failure destroys
      the stream; a truncated zip is never delivered as success (no
      central directory = unzip refuses it, which is the honest outcome).

## 6. Memory and timeout budget — the 60-second route

- [ ] Route keeps `maxDuration = 60` and `force-dynamic`, same as the JSON
      export. Do not raise it to make oversized parts pass; caps (§8) are
      sized to the limit, and raising the limit is a plan/cost decision
      for Kyle, not an implementer shortcut. (Other routes use 300 s —
      that precedent does not transfer to a $0 export.)
- [ ] Budget the 60 s explicitly and test the pieces: inventory listing
      deadline (closure uses 20 s; export preview and part 1 share one
      inventory pass where possible), then per-part streaming. A part
      that cannot finish fails whole with retry copy; parts already
      downloaded stay valid (§8).
- [ ] Per-file read is bounded: largest single object is a 25 MiB
      attachment (`MAX_ATTACHMENT_BYTES`); photos ≤10 MiB, logo ≤1 MiB.
      Verify the installed `@supabase/supabase-js` storage surface at
      build time: if `download()` returns a whole `Blob`, that is one
      file (≤25 MiB) in memory at a time — acceptable only if the writer
      releases it before the next file and the bound is documented and
      tested; preferred is a streamed authenticated object GET
      (`/storage/v1/object/<bucket>/<path>` shape from
      `attachmentUploadUrl`) using the owner's session, piping
      `response.body` through hash + zip with backpressure. Either way:
      **never the whole part, never the whole bundle, never all files**
      in memory, and the JSON is streamed into the zip, not
      `JSON.stringify`-ed whole first (the #108 whole-in-memory flag is
      fixed here, not inherited).
- [ ] Session token handling if the streamed GET is used: token from the
      server client session only, sent only to the Supabase storage
      origin, never logged, never in the manifest/README/audit line,
      never in a URL. `noStoreFetch` semantics preserved (no Next data
      cache on storage reads).
- [ ] Bounded concurrency: files fetched sequentially into the zip (entry
      order is deterministic); at most one storage read in flight per
      part unless a measured need appears. One concurrent export per
      company + short cooldown after a completed full export, honest
      "try again in a few minutes" copy; lapsed owners keep access.
- [ ] Browser side must not repeat `res.blob()`: a 200 MiB part held in
      page memory will kill low-end phones. Download via a plain anchor
      navigation to the part URL (cookie auth rides along, browser
      streams to disk, native progress/cancel), or File System Access
      streaming where available with anchor fallback. `Content-Length`
      is unknown for a streamed zip — send chunked, no fake length;
      progress UI says size is approximate (inventory total), completion
      is the browser's download finishing plus checksum verification.
- [ ] Headers on every part response: `Content-Type: application/zip`,
      `Content-Disposition` with the part file name,
      `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` —
      same discipline as the JSON route.

## 7. Manifest and checksums — computed while streaming

- [ ] Manifest per BS §3: `bundle_format:
      "ScopeIron-company-export-bundle"`, `bundle_version: 1`, fresh
      `export_id` (uuid) per export, `exported_by: "company owner"`
      (never a login email), company name/province, `part: {index, of}`,
      `data_file` (part 1 only, `null` later) with its SHA-256 and
      `row_counts`, per-file entries (`bucket`, `storage_path`,
      `zip_path`, `original_file_name`, `content_type`, `size_bytes`,
      `sha256`, `created_at`, `record`, `references`,
      `signed_evidence`, `signed_at`), `totals` + `by_bucket`,
      `completeness`, `missing`, `unrecorded_found`, `omitted`
      (tables/columns/secrets), honest `notes` including the blind spot.
- [ ] Each file's SHA-256 computed over the bytes actually written to the
      zip, in the same pass (hash transform between storage read and zip
      writer — no second read). Size checked against inventory metadata;
      size or hash mismatch aborts the part.
- [ ] `checksums.sha256` in `sha256sum` format covering every other entry
      including `manifest.json`; the manifest does not checksum itself.
      Verification needs no Scope Iron code: `sha256sum -c
      checksums.sha256` after unzip.
- [ ] `README.txt`: what is inside, what is deliberately not (BS §7/§9),
      sensitive-data warning, EXIF/GPS warning (original bytes, no
      stripping by default), how to verify, never mix parts from
      different `export_id`s, re-export after closure is impossible.
- [ ] No field anywhere contains a signed URL, token, password, API key,
      Stripe id, or login email (§9); fixture scan in §11 proves it.

## 8. Parts, caps, and resume

- [ ] Caps are constants with the BS defaults, pinned by test:
      `MAX_PART_BYTES = 200 MiB` (209,715,200 bytes) and
      `MAX_PART_FILES = 1,000` per part, **no total hard cap** — a big
      company gets more parts, never a refusal or truncation. Caps are
      injectable parameters defaulting to these constants so tests split
      parts with kilobyte fixtures instead of allocating 200 MiB (§11).
- [ ] Assignment deterministic in manifest order; `company-data.json` +
      manifest + README + checksums ride in part 1 and count toward its
      byte cap. A single file can never overflow a part (25 MiB max <
      200 MiB). Open edge to decide in the implementing PR, failing whole
      honestly until decided: `company-data.json` alone over the part cap
      (huge row counts) — options are a JSON-only part 1 over cap with
      the overage named in the UI, or fail-whole with support copy;
      silently truncating or splitting the JSON mid-file is not an option.
- [ ] Inventory preview before any download: file count, total bytes,
      part count, per-bucket breakdown, signed-evidence count, blind-spot
      note. The owner commits knowing the size.
- [ ] Part requests are stateless but drift-proof: each part request
      carries the `export_id` + inventory digest from preview; the server
      recomputes inventory and refuses (409, "your files changed — start
      the export again") if the digest differs, so parts from one export
      can never silently span two inventories. No server-side stored
      bundle, no new bucket, no stored-bundle retention — the $0 design.
      Async stored bundle (7-day auto-delete, ≤24-hour link) stays a
      separate Kyle decision, unbuilt and unimplied.
- [ ] Resume is per part: a failed part re-downloads whole; the part cap
      bounds the loss. Each part verifies independently (own manifest
      slice + checksums); part 1 manifest carries master totals. No HTTP
      Range on a generated zip — do not pretend otherwise.
- [ ] Part parameter validation: index within `1..of`, digest shape,
      owner gate re-checked on **every** part request (not just preview).

## 9. Owner-only, secrets, and no signed URLs

- [ ] `requireApi({ minRank: 5 })` on preview and every part; no `write`
      flag, so lapsed owners export. Admin/PM/foreman/crew and signed-out
      refuse. There is no admin tier for the bundle.
- [ ] **Signed URLs never appear in the bundle** and are never minted by
      export code: no `createSignedUrl` / `createSignedUrls` import or
      call in the new lib/route (grep-gated, §11). A links-only export is
      rejected at any expiry — links die in 300–3,600 s, are bearer
      credentials while alive, and point at nothing after closure.
      Bundled bytes are the export.
- [ ] Secrets excluded by construction: invitation `token`, proposal-share
      `token_hash`, Stripe customer/subscription ids, auth users/password
      hashes, API keys/service credentials, signed URLs, owner login
      email. Server-only tables stay out and stay listed in
      `omitted.tables`, mirroring #108 `omitted_tables`.
- [ ] No service-role client in export code; every read as the owner under
      row/storage security. No other company's rows or files can appear.
- [ ] No emailing the bundle or a link to it; no server-side copy; audit
      log line only (company, time, file count, bytes, part count — no
      file paths, no contents, no token). Kyle's personal contact details
      appear nowhere in bundle, README, or copy; public support address
      does not belong inside a customer data bundle either.
- [ ] Zip password encryption not offered (weak legacy / patchy AES
      support; forgotten password at closure is data loss) unless Kyle
      decides otherwise.

## 10. UI and closure sequencing

- [ ] Owner tools: bundle entry beside the JSON `ExportPanel`, inventory
      preview first (§8), per-part download buttons with sizes, blind-spot
      and sensitive-data copy in plain words, JSON-only download kept.
- [ ] Close panel, in order: (1) inventory of what closure destroys
      (records, files/bytes by bucket, signed-evidence count — same
      inventory code as export); (2) bundle offer (all parts, with sizes)
      + JSON offer before the confirm-name field enables; (3) closure
      proceeds only on downloaded-and-opened confirmation (checkbox naming
      part count, never pre-checked), in-app verification, or the explicit
      **waiver** (separate unchecked-by-default acknowledgment naming file
      count and bytes permanently lost, logged with the closure);
      (4) existing order unchanged — exact-name confirmation → billing
      cancelled fail-closed → files removed from all three buckets
      (incomplete listing stops closure) → `close_company` → sign-out.
- [ ] Failed/partial export or incomplete inventory blocks closure until
      resolved or waived with the failure named in the waiver copy.
- [ ] Done-screen honesty: files removed, files left by bucket and why
      (signed/lapsed protection → `protected-unknown`, retained,
      unreachable, never auto-swept; a completed export does not
      authorize sweeping them), bundle is now the owner's only copy,
      pre-closure signed links remain bearer links until expiry.
- [ ] Retention unchanged by export: no server-side bundle retention;
      deliberately retained non-file data (auth logins, CASL suppression,
      outreach logs, Stripe records, backups ageing out) neither included
      nor deleted, and `omitted`/`notes` say so.

## 11. Tests and fixtures — stubbed storage, no live anything

Fixture/stubbed storage only; no live DB, storage, email, or Stripe.
Extend the `tests/helpers/fake-supabase.ts` pattern with a fake storage
reader (list + streamed download over an in-memory
`Map<bucket, Map<path, Uint8Array>>`, with injectable list/download
errors, deadline behaviour, and per-object metadata), or a dedicated
`tests/helpers/fake-storage.ts` if sharing would disturb existing tests.

- [ ] Zip writer unit tests: store + deflate entries round-trip through a
      test-side central-directory reader (no new dependency to read what
      we wrote); CRC-32 test vectors; data-descriptor entries readable;
      UTF-8 names; writer refuses >65,535 entries / >4 GiB offsets;
      laziness — pulling the first chunk does not consume the whole
      source (memory bound is asserted, not assumed).
- [ ] Cap constants pinned: 200 MiB = 209,715,200 bytes, 1,000 files, no
      total cap; split-by-bytes and split-by-count both exercised with
      injected small caps; deterministic assignment; part numbering and
      file names (`-part-001-of-003`).
- [ ] Owner-only: admin/PM/foreman/crew/signed-out refuse on preview and
      parts; lapsed owner succeeds; another company's paths never appear;
      path outside `<company id>/` aborts.
- [ ] Manifest contract + checksum: totals equal entry sums, by-bucket
      correct, every `sha256` and `checksums.sha256` verify against zip
      entries, tampering one byte fails verification, mid-export
      size/hash mismatch aborts the part.
- [ ] No secrets / no signed URLs: scan generated manifest, JSON, README
      for `token_hash`, invitation token values, Stripe id prefixes,
      signed-URL patterns (`token=` / `/object/sign/`), email-shaped
      `exported_by`; grep gate that export lib/route contain no
      `createSignedUrl`, no `createSupabaseAdminClient`, no service-role
      env name.
- [ ] Inventory reconciliation: recorded-but-missing fails whole;
      listed-but-unrecorded included + flagged; duplicate references
      bundle once with both references; incomplete listing fails whole;
      blind-spot note present in manifest and UI copy.
- [ ] Signed evidence: signed daily-log + tailgate/LOTO photos included,
      `signed_evidence: true` with `signed_at`, hash equals storage bytes
      (original bytes, no recompression/resize/EXIF strip).
- [ ] Path safety: hostile original names (`../`, absolute, backslash,
      leading dot, 300 chars, duplicates, unicode) produce safe unique
      entry paths, originals preserved in manifest.
- [ ] Drift/resume: inventory changed between preview and part 2 → 409,
      no part served; mixed `export_id` parts detectable from manifests;
      each part verifies independently.
- [ ] Closure gate: refuses before verified/waiver; waiver needs its own
      unchecked acknowledgment naming counts/bytes; failed export blocks;
      after verification the #134 order/reporting unchanged; **no delete
      before export verified** asserted with the fake storage `removed`
      log empty until the gate passes.
- [ ] Registry tripwire: export bucket list equals every bucket the
      migrations create (shared with #134's closure test), so a fourth
      bucket cannot silently escape export or closure.
- [ ] Timeout/deadline: fake-clock inventory deadline expiry fails whole
      with retry copy; no partial bundle, no stored copy left behind.

## 12. Proof and rollout — after the build, on the live site

- [ ] Throwaway company only, never a real one: owner downloads a bundle
      containing an attachment, a signed-record photo, and a logo;
      `unzip -t` clean, `sha256sum -c checksums.sha256` clean, files open;
      multi-part export with a second part verified independently.
- [ ] Admin refused in the UI and by direct part URL; lapsed owner
      succeeds; inventory preview counts match what closure later reports.
- [ ] Closure on the throwaway offers the bundle first, blocks until
      verified/waived, waiver path names counts/bytes; done screen states
      files left by bucket.
- [ ] Screenshots for Kyle at each milestone; production on scopeiron.ca
      matches the merged build (preview success is not proof).
- [ ] All proof/test data in Kyle's company wiped after final signed-in
      proof and before any outreach, per standing rule; dashboard-zero
      verified.
- [ ] Only after proof: closure copy updated to offer export-then-delete
      for files. Until then the honest "download excludes files" copy
      stays.

## 13. Risks and open questions for the implementing lane

- Storage read surface: confirm whether the pinned supabase-js version
  streams downloads or returns whole Blobs; the §6 bound (one ≤25 MiB
  file) holds either way, but the streamed GET is preferred and its
  session-token handling must be reviewed, not improvised.
- Egress/time on real companies: thousands of photos means many parts and
  repeated inventory listings; measure on the throwaway with a large
  fixture before promising part sizes to owners. Supabase egress cost at
  $0 budget is a Kyle-visible number if it stops being negligible.
- `company-data.json` over the part cap (§8) needs a recorded decision.
- Function memory on the current Vercel plan is not asserted here; the
  design's bound is one chunk + one file at most, which is the point —
  if proof shows pressure, shrink chunk/file buffering, never raise caps
  or `maxDuration` silently.
- The attachments blind spot and `protected-unknown` retention remain
  Kyle/lawyer decisions; this export neither closes nor settles them and
  must not be sold as doing so.

## Definition of done

All §3 steps landed with §11 tests green, §12 proof on scopeiron.ca with
screenshots, closure offering verified-or-waiver export before any file
delete, blind spot stated everywhere completeness is claimed, and no
signed URL, secret, service-role read, stored bundle, or new dependency
introduced along the way.
