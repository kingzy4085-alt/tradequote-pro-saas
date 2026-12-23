# Attachments and file storage

How files are stored, what is checked, and — just as plainly — what is not.
Code: `lib/attachments.ts`, `lib/file-content.ts`, `lib/company-logo.ts`,
`app/api/attachments/`, `app/api/company/logo/route.ts`.
Database and storage rules: `supabase/migrations/20261113000130_attachments.sql`
(attachments) and the company-logo migration. Tests: `tests/attachments.test.ts`
(shared rules and routes, storage stubbed) and `tests/attachments.db.test.ts`
(bucket, rows and storage rules on embedded Postgres).

## Where files live

| Kind | Bucket | Path | Who |
| --- | --- | --- | --- |
| Drawings / Documents / Site Vault attachments | `attachments` (private) | `<company>/<module>/<record>/<random uuid>.<ext>` | Module read/write/remove ranks, enforced in storage and row rules, not just the routes |
| Company logo | `company-logos` (private) | `<company>/logo-<uuid>.png\|jpg` | Owner/admin (rank 4) |
| Job photos (daily logs, safety, records) | `job-photos` (private) | `<company>/…/<record>/<uuid>.<ext>` | Separate rules; see "Not covered here" |

No bucket is public and nothing assumes one is. Files are reached only through
short-lived signed links: attachments 300 seconds, logo 600 seconds. A signed
link is a **bearer link** — anyone holding it can open the file until it
expires, signed in or not. Every click asks the server for a fresh one, and
the route answers `Cache-Control: private, no-store`, but a link pasted into
an email or chat works for its full five minutes. Do not describe links as
"only you can open this".

## What may be attached

PDF, PNG, JPG/JPEG, WEBP, DWG, DXF, DOCX, XLSX, TXT, CSV. No SVG (it can carry
script), no HTML, no executables, no archives, no HEIC. At most 25 MB per file
and 100 files per record; both are enforced by the bucket/row rules as well as
the app. The stored file name is a random UUID — the original name is only
display/download text, cleaned of folders, controls, direction-changing and
zero-width marks, and Windows device names (`CON.pdf` → `_CON.pdf`).

Checks, in order:

1. **Browser**: extension, reported type agreement, size, same-name-same-size
   duplicate, per-record count. Convenience only; none of it is trusted.
2. **Storage**: private bucket, 25 MB cap, allowed MIME list, path shape,
   company/module/record/rank rules. Storage sees only the type the uploader
   *claims*, so this alone does not prove what a file is.
3. **Server, before recording** (`POST /api/attachments/[module]/[id]`):
   - the object exists in this record's folder (folder built from the
     session's company, never the request);
   - the **stored size** is what gets recorded, not the claimed size, and a
     stored type that disagrees with the extension is refused;
   - the same name at the same size already on the record is a 409;
   - the first 256 KB are read back through a range request and the **bytes
     must agree with the extension** (`lib/file-content.ts`): PDF header,
     PNG/JPEG/WEBP signatures, ZIP package for DOCX/XLSX, `AC10xx` for DWG,
     DXF sections, and text that is not binary or a web page/script. Programs
     and scripts (MZ, ELF, Mach-O, `#!`) are refused under every extension.
     A file that fails is removed from storage; a head that cannot be read
     fails closed with 502 and keeps the file so a retry can record it.
   - pictures over 200 megapixels (or 100,000 px on a side) are refused: a
     small compressed file can expand to gigabytes in a browser tab. The
     logo limit is 25 megapixels. A JPEG whose size sits past the bytes read
     passes on format alone.
4. **Database**: row shape, name/extension/type agreement, size bounds,
   100-per-record trigger, insert only for a file already in storage, rows
   never edited, no update grant.

## Opening and deleting

- Pictures and PDFs open in the browser. Everything else — TXT, CSV, DWG,
  DXF, DOCX, XLSX, anything unrecognised — is forced to download under its
  own name, `?download=1` or not, so it cannot be rendered or sniffed into a
  page. Content-Disposition/nosniff on the final response are storage's
  headers, not ours; the forced-download parameter is the control we own.
- The open route only signs a row whose path sits in this record's folder
  with the recorded name extension and type. Anything else is a 404.
- Delete removes the file first, then the row, and **checks storage's answer**:
  a remove storage silently refuses (empty list, no error) keeps the row and
  returns 502 instead of orphaning the file. A file already gone from storage
  still deletes its row.
- Recording failures remove the unrecorded object (except "already attached",
  where the object is the recorded file). Deleting a record sweeps its whole
  folder, recorded or not, paging past the first 1,000 objects.

## Honest limits

- **No virus/malware scanning.** Nothing scans uploads, and no copy anywhere
  may claim files are scanned or safe. The byte check proves format, not
  innocence: a real PDF, DOCX or XLSX can still carry hostile content for the
  program that opens it. DOCX/XLSX internals are not inspected beyond the ZIP
  signature.
- **EXIF is kept.** Phone photos attached as JPG/PNG/WEBP retain their EXIF
  block, which can include GPS coordinates; anyone who can open the file (or
  holds a signed link) can read it. The head check detects EXIF
  (`sniffImageHead(...).hasExif`) but does not strip or refuse it — refusing
  would block ordinary site photos. Stripping needs a re-encode step that
  does not exist yet; until then, do not promise location data is removed.
- **CSV formula injection is not rewritten.** A CSV cell starting with `=`,
  `+`, `-` or `@` can act as a formula when opened in a spreadsheet. Files
  download rather than render, but the content is stored as uploaded.
- **No per-company storage quota.** The caps are per file (25 MB) and per
  record (100 files), so one record can hold 2.5 GB and a company total is
  unbounded. A route-side sum would be wrong (row rules hide modules below
  the caller's read rank, e.g. Site Vault from a foreman), so a real quota
  needs a database aggregate/trigger — parked with the DB lane, no migration
  applied from here. Recommended starting point when it lands: a company cap
  in the low single-digit GB with the same "delete some files" wording, set
  against the storage plan actually paid for.
- **Duplicate detection is name + size**, checked in the browser and again on
  the server, with no database uniqueness behind it: two simultaneous uploads
  of the same file can both land. Content hashing would need the whole file
  read back, which the head check deliberately avoids.
- **Orphans can still exist**: an upload whose record request never arrives
  (tab closed mid-upload), or a storage remove that fails during cleanup.
  They sit in the record's folder, invisible in the UI, and are swept when
  the record is deleted. There is no periodic orphan sweep.
- **Company closure does not remove the `attachments` bucket.**
  `lib/company-closure.ts` empties `job-photos` and `company-logos` only, so
  closing a company leaves its drawings/documents/vault files in storage.
  That file is outside this lane's partition; adoption is flagged in the PR.
- Signed-link expiry is the only revocation: deleting a file does not recall
  a link already handed out beyond storage refusing a missing object, and
  there is no per-link audit log.

## Not covered here (flagged for their lanes)

- **Job photos** (`job-photos`, daily logs / safety / record editor): browser
  compresses and uploads with the claimed type; there is no server byte
  check, and signed links last 3,600 seconds. `checkFileHead` in
  `lib/file-content.ts` is ready to adopt where those uploads are recorded.
- **AI scope/voice uploads** (`app/api/ai/*`, `lib/upload-limits.ts`): files
  go to a model provider, not storage; their type/size rules live with the
  AI lane.
- **Other modules have no attachments.** Only drawings, documents and
  site-vault take files; the module list, ranks and SQL agree on those three
  and widening it is a database change, not a UI toggle.
- Controls registers (#84) and module pages were not touched by this lane;
  the files UI needs no change for the server checks, but its error copy
  could one day mention the byte check and EXIF.

## Proof still owed

Signed-in production proof after merge/deploy (Vercel rate limit blocks it
now): attach a real PDF/PNG/DWG to a drawing, document and vault item;
confirm a renamed program is refused and gone from storage; open a TXT (must
download), open a PDF (must render), delete a file, and confirm a lower-rank
user and another company cannot open it. Fixture tests here use stubbed
storage and never upload to production.
