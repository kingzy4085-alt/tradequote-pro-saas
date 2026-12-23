// File attachments above the database: the shared rules in lib/attachments.ts and
// lib/file-content.ts, and the upload/download/delete routes with Supabase mocked.
// The bucket, row and storage rules themselves are in tests/attachments.db.test.ts.
// No real file reaches real storage here: heads are byte fixtures, storage is a stub.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ATTACHMENT_HEAD_BYTES,
  MAX_ATTACHMENT_BYTES,
  attachmentFolder,
  checkAttachmentFile,
  cleanFileName,
  isDuplicateAttachment,
  parseAttachmentUpload,
  recordFilePaths,
  shouldForceDownload,
  storageRemoveConfirmed,
  verifyStoredAttachment,
  withDownloadName,
} from '@/lib/attachments';
import { checkFileHead, sniffImageHead } from '@/lib/file-content';
import { logoBytesProblem } from '@/lib/company-logo';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ require: vi.fn() }));
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), requireApi: mocks.require }));

import { POST as recordUpload } from '@/app/api/attachments/[module]/[id]/route';
import { DELETE as deleteFile, GET as openFile } from '@/app/api/attachments/[module]/[id]/[file]/route';
import { POST as uploadLogo } from '@/app/api/company/logo/route';

const COMPANY = '11111111-1111-4111-8111-111111111111';
const RECORD = '22222222-2222-4222-8222-222222222222';
const FILE_ID = '33333333-3333-4333-8333-333333333333';
const FOLDER = attachmentFolder(COMPANY, 'drawings', RECORD);

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const be16 = (n: number) => [(n >>> 8) & 255, n & 255];

const png = (width = 800, height = 600) =>
  bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], be32(13), 'IHDR', be32(width), be32(height), [8, 2, 0, 0, 0], be32(0));
const jpeg = (width = 800, height = 600, exif = false) =>
  bytes(
    [0xff, 0xd8],
    ...(exif ? [[0xff, 0xe1], be16(16), 'Exif', [0, 0], [1, 2, 3, 4, 5, 6, 7, 8]] : []),
    [0xff, 0xc0],
    be16(17),
    [8],
    be16(height),
    be16(width),
    [3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1],
    [0xff, 0xd9]
  );
const webp = (width = 800, height = 600) =>
  bytes('RIFF', be32(22).reverse(), 'WEBP', 'VP8X', [10, 0, 0, 0], [0x08, 0, 0, 0], [(width - 1) & 255, ((width - 1) >> 8) & 255, ((width - 1) >> 16) & 255], [(height - 1) & 255, ((height - 1) >> 8) & 255, ((height - 1) >> 16) & 255]);
const pdf = bytes('%PDF-1.7\n', [0xe2, 0xe3, 0xcf, 0xd3], '\n1 0 obj\n');
const zip = bytes([0x50, 0x4b, 0x03, 0x04], [20, 0, 0, 0], '[Content_Types].xml');
const exe = bytes('MZ', [0x90, 0, 3, 0, 0, 0]);

describe('the bytes have to agree with the extension', () => {
  it.each([
    ['pdf', pdf],
    ['png', png()],
    ['jpg', jpeg()],
    ['jpeg', jpeg()],
    ['webp', webp()],
    ['docx', zip],
    ['xlsx', zip],
    ['dwg', bytes('AC1032', [0, 0, 0])],
    ['dxf', bytes('  0\nSECTION\n  2\nHEADER\n  9\n$ACADVER\n')],
    ['txt', bytes('Torque to 25 Nm.\n')],
    ['csv', bytes('item,qty\nbolt,4\n')],
  ])('accepts a real .%s', (ext, head) => expect(checkFileHead(ext, head).ok, ext).toBe(true));

  it.each([
    ['pdf', exe, 'a program renamed .pdf'],
    ['png', bytes('<svg onload=alert(1)>'), 'a script-bearing SVG renamed .png'],
    ['jpg', png(), 'a PNG renamed .jpg'],
    ['pdf', bytes('<html><script>alert(1)</script>'), 'a web page renamed .pdf'],
    ['docx', exe, 'a program renamed .docx'],
    ['txt', bytes('<html><body>hi'), 'a web page renamed .txt'],
    ['csv', bytes('<!DOCTYPE html><html>'), 'a web page renamed .csv'],
    ['txt', bytes('hello', [0], 'world'), 'binary data renamed .txt'],
    ['dwg', pdf, 'a PDF renamed .dwg'],
    ['dxf', bytes('just some notes'), 'notes renamed .dxf'],
    ['exe', exe, 'an extension that cannot be attached at all'],
  ])('refuses %s: %s', (ext, head) => expect(checkFileHead(ext, head).ok).toBe(false));

  it('refuses a picture too large to open safely, however small the file', () => {
    expect(checkFileHead('png', png(60000, 60000)).ok).toBe(false);
    expect(checkFileHead('jpg', jpeg(20000, 20000)).ok).toBe(false);
    expect(checkFileHead('png', png(12000, 9000)).ok).toBe(true); // a large scanned sheet still opens
  });

  it('reads picture sizes and notices EXIF without refusing the photo', () => {
    expect(sniffImageHead(png(1024, 768))).toMatchObject({ format: 'png', width: 1024, height: 768, hasExif: false });
    expect(sniffImageHead(jpeg(4032, 3024, true))).toMatchObject({ format: 'jpeg', width: 4032, height: 3024, hasExif: true });
    expect(sniffImageHead(webp(640, 480))).toMatchObject({ format: 'webp', width: 640, height: 480, hasExif: true });
    expect(checkFileHead('jpg', jpeg(4032, 3024, true)).ok).toBe(true);
  });

  it('a logo is held to a smaller picture size than an attachment', () => {
    expect(logoBytesProblem(png(1200, 400))).toBeNull();
    expect(logoBytesProblem(png(20000, 20000))).toMatch(/too large/);
    expect(logoBytesProblem(webp())).toMatch(/PNG or JPEG/);
  });
});

describe('names', () => {
  it('strips folders, controls and the marks that disguise an extension', () => {
    expect(cleanFileName('../../etc/plan.pdf')).toBe('-..-etc-plan.pdf');
    expect(cleanFileName('C:\\plans\\a.pdf')).toBe('C:-plans-a.pdf');
    expect(cleanFileName('plan\u202Efdp.exe.pdf')).toBe('planfdp.exe.pdf');
    expect(cleanFileName('plan\u200B.pdf')).toBe('plan.pdf');
    expect(cleanFileName('two\nlines.pdf')).toBe('two lines.pdf');
    expect(cleanFileName('...plan.pdf')).toBe('plan.pdf');
  });

  it('keeps a download saveable on Windows', () => {
    expect(cleanFileName('CON.pdf')).toBe('_CON.pdf');
    expect(cleanFileName('com1.csv')).toBe('_com1.csv');
    expect(cleanFileName('console.pdf')).toBe('console.pdf');
  });

  it('refuses a name that is only an extension', () => {
    expect(checkAttachmentFile({ name: '.pdf', type: 'application/pdf', size: 10 }).ok).toBe(false);
    expect(checkAttachmentFile({ name: 'plan.pdf', type: 'application/pdf', size: 10 }).ok).toBe(true);
    expect(checkAttachmentFile({ name: 'plan.pdf', type: 'application/pdf', size: 10.5 }).ok).toBe(false);
  });

  it('a download name never breaks the link, whatever the row holds', () => {
    expect(withDownloadName('https://x/y?token=1', 'Plan (Rev 2).pdf')).toBe('https://x/y?token=1&download=Plan%20(Rev%202).pdf');
    expect(withDownloadName('https://x/y', 'bad\uD800name.pdf')).toContain('download=badname.pdf');
    expect(withDownloadName('https://x/y', '\u202E')).toContain('download=file');
  });

  it('only pictures and PDFs open in the browser; the rest download', () => {
    expect(shouldForceDownload('image/png')).toBe(false);
    expect(shouldForceDownload('application/pdf')).toBe(false);
    for (const type of ['text/plain', 'text/csv', 'image/vnd.dwg', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/html']) {
      expect(shouldForceDownload(type), type).toBe(true);
    }
  });
});

describe('what storage holds is the truth', () => {
  const upload = { path: `${FOLDER}${FILE_ID}.pdf`, file_name: 'plan.pdf', content_type: 'application/pdf', size_bytes: 10 };

  it('records the stored size, not the claimed one', () => {
    const checked = verifyStoredAttachment(upload, { name: `${FILE_ID}.pdf`, metadata: { size: 2048, mimetype: 'application/pdf' } });
    expect(checked).toMatchObject({ ok: true, data: { size_bytes: 2048 } });
  });

  it('refuses a missing, oversized or differently-typed object', () => {
    expect(verifyStoredAttachment(upload, null)).toMatchObject({ ok: false, status: 409 });
    expect(verifyStoredAttachment(upload, { name: 'x', metadata: { size: MAX_ATTACHMENT_BYTES + 1, mimetype: 'application/pdf' } })).toMatchObject({ ok: false, status: 413 });
    expect(verifyStoredAttachment(upload, { name: 'x', metadata: { size: 10, mimetype: 'text/html' } })).toMatchObject({ ok: false, status: 400 });
    expect(verifyStoredAttachment(upload, { name: 'x', metadata: { size: 10, mimetype: 'application/octet-stream' } })).toMatchObject({ ok: false, status: 400 });
  });

  it('spots the same name at the same size, and a remove that removed nothing', () => {
    expect(isDuplicateAttachment([{ file_name: 'Plan.PDF', size_bytes: 10 }], 'plan.pdf', 10)).toBe(true);
    expect(isDuplicateAttachment([{ file_name: 'plan.pdf', size_bytes: 11 }], 'plan.pdf', 10)).toBe(false);
    expect(storageRemoveConfirmed([{ name: upload.path }], upload.path)).toBe(true);
    expect(storageRemoveConfirmed([], upload.path)).toBe(false);
    expect(storageRemoveConfirmed(null, upload.path)).toBe(false);
  });

  it('parseAttachmentUpload still ties the path to the record folder', () => {
    expect(parseAttachmentUpload({ path: upload.path, file_name: 'plan.pdf', content_type: 'application/pdf', size_bytes: 10 }, FOLDER).ok).toBe(true);
    expect(parseAttachmentUpload({ path: `${COMPANY}/drawings/${RECORD}/../${FILE_ID}.pdf`, file_name: 'plan.pdf', content_type: 'application/pdf', size_bytes: 10 }, FOLDER).ok).toBe(false);
  });

  it('pages through a record folder instead of stopping at the first thousand', async () => {
    const names = Array.from({ length: 1500 }, (_, i) => ({ id: String(i), name: `${String(i).padStart(36, '0')}.pdf` }));
    const supabase = {
      from: () => ({ select: () => ({ eq: () => ({ eq: async () => ({ data: [], error: null }) }) }) }),
      storage: { from: () => ({ list: async (_folder: string, opts: { limit: number; offset: number }) => ({ data: names.slice(opts.offset, opts.offset + opts.limit), error: null }) }) },
    };
    const result = await recordFilePaths(supabase as never, 'drawings', RECORD, COMPANY);
    expect('paths' in result && result.paths).toHaveLength(1500);
  });
});

// --- Routes, with storage stubbed ---

interface StoredStub {
  head: Uint8Array;
  size: number;
  mimetype: string;
  refuseRemove?: boolean;
}

function signedIn(objects: Record<string, StoredStub>, tables: Record<string, Record<string, unknown>[]> = {}) {
  const fake = fakeSupabase(
    { drawings: [{ id: RECORD }], record_attachments: [], companies: [{ id: COMPANY, logo_path: null }], ...tables },
    { keys: { record_attachments: 'path' } }
  );
  const removed: string[] = [];
  const storage = {
    list: async (folder: string, opts: { search?: string } = {}) => ({
      data: Object.entries(objects)
        .filter(([path]) => path.startsWith(`${folder}/`) && (!opts.search || path.slice(folder.length + 1).includes(opts.search)))
        .map(([path, o]) => ({ id: path, name: path.slice(folder.length + 1), metadata: { size: o.size, mimetype: o.mimetype } })),
      error: null,
    }),
    remove: async (paths: string[]) => {
      const gone = paths.filter((p) => objects[p] && !objects[p].refuseRemove);
      for (const p of gone) { delete objects[p]; removed.push(p); }
      return { data: gone.map((name) => ({ name })), error: null };
    },
    createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://storage.example/${path}?token=1` }, error: null }),
    upload: async (path: string) => ({ data: { path }, error: null }),
  };
  const supabase = Object.assign(fake, { storage: { from: () => storage } });
  mocks.require.mockResolvedValue({ supabase, company: { id: COMPANY } });
  return { fake, objects, removed };
}

const post = (body: unknown) =>
  recordUpload(new Request('http://x/api/attachments/drawings/' + RECORD, { method: 'POST', body: JSON.stringify(body) }), {
    params: Promise.resolve({ module: 'drawings', id: RECORD }),
  });

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url: string, init: { headers: Record<string, string> }) => {
    expect(init.headers.Range).toBe(`bytes=0-${ATTACHMENT_HEAD_BYTES - 1}`);
    const path = decodeURIComponent(new URL(url).pathname.slice(1));
    const head = heads[path];
    return head ? new Response(head as BodyInit, { status: 206 }) : new Response('no', { status: 404 });
  });
});
afterEach(() => vi.unstubAllGlobals());

let heads: Record<string, Uint8Array> = {};

describe('recording an upload', () => {
  const path = `${FOLDER}${FILE_ID}.pdf`;
  const body = { path, file_name: 'plan.pdf', content_type: 'application/pdf', size_bytes: 10 };

  it('records a real PDF at its stored size', async () => {
    heads = { [path]: pdf };
    const { fake } = signedIn({ [path]: { head: pdf, size: 2048, mimetype: 'application/pdf' } });
    const res = await post(body);
    expect(res.status).toBe(201);
    expect(fake.tables.record_attachments[0]).toMatchObject({ path, size_bytes: 2048 });
  });

  it('refuses a program renamed .pdf and takes it back out of storage', async () => {
    heads = { [path]: exe };
    const { fake, objects, removed } = signedIn({ [path]: { head: exe, size: 2048, mimetype: 'application/pdf' } });
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: expect.stringMatching(/does not look like a real .pdf/) });
    expect(fake.tables.record_attachments).toHaveLength(0);
    expect(removed).toEqual([path]);
    expect(objects[path]).toBeUndefined();
  });

  it('refuses the same name at the same size twice, whoever asks', async () => {
    heads = { [path]: pdf };
    const { removed } = signedIn(
      { [path]: { head: pdf, size: 2048, mimetype: 'application/pdf' } },
      { record_attachments: [{ id: 'x', module: 'drawings', record_id: RECORD, file_name: 'Plan.pdf', size_bytes: 2048, path: `${FOLDER}other.pdf` }] }
    );
    const res = await post(body);
    expect(res.status).toBe(409);
    expect(removed).toEqual([path]);
  });

  it('fails closed, keeping the file, when its head cannot be read', async () => {
    heads = {};
    const { objects } = signedIn({ [path]: { head: pdf, size: 2048, mimetype: 'application/pdf' } });
    const res = await post(body);
    expect(res.status).toBe(502);
    expect(objects[path]).toBeDefined();
  });

  it('a file that never reached storage is a conflict, not a record', async () => {
    heads = {};
    signedIn({});
    expect((await post(body)).status).toBe(409);
  });
});

describe('opening and deleting', () => {
  const row = { id: FILE_ID, module: 'drawings', record_id: RECORD, path: `${FOLDER}${FILE_ID}.txt`, file_name: 'notes.txt', content_type: 'text/plain', size_bytes: 10 };
  const open = (query = '') =>
    openFile(new Request(`http://x/api/attachments/drawings/${RECORD}/${FILE_ID}${query}`), {
      params: Promise.resolve({ module: 'drawings', id: RECORD, file: FILE_ID }),
    });

  it('a text file downloads under its own name even without being asked', async () => {
    signedIn({}, { record_attachments: [row] });
    const res = await open('?json=1');
    const json = await res.json();
    expect(json.data.url).toContain('download=notes.txt');
    expect(res.headers.get('cache-control')).toContain('no-store');
  });

  it('a PDF opens in the browser', async () => {
    signedIn({}, { record_attachments: [{ ...row, path: `${FOLDER}${FILE_ID}.pdf`, file_name: 'plan.pdf', content_type: 'application/pdf' }] });
    const json = await (await open('?json=1')).json();
    expect(json.data.url).not.toContain('download=');
  });

  it('never signs a row pointing outside its record folder or at another type', async () => {
    signedIn({}, { record_attachments: [{ ...row, path: `${COMPANY}/site-vault/${RECORD}/${FILE_ID}.txt` }] });
    expect((await open('?json=1')).status).toBe(404);
    signedIn({}, { record_attachments: [{ ...row, content_type: 'text/html' }] });
    expect((await open('?json=1')).status).toBe(404);
  });

  it('a delete storage silently refuses keeps the row and says so', async () => {
    const { fake } = signedIn(
      { [row.path]: { head: bytes('hi'), size: 10, mimetype: 'text/plain', refuseRemove: true } },
      { record_attachments: [row] }
    );
    const res = await deleteFile(new Request('http://x', { method: 'DELETE' }), {
      params: Promise.resolve({ module: 'drawings', id: RECORD, file: FILE_ID }),
    });
    expect(res.status).toBe(502);
    expect(fake.tables.record_attachments).toHaveLength(1);
  });

  it('a file already gone from storage still deletes its row', async () => {
    const { fake } = signedIn({}, { record_attachments: [row] });
    const res = await deleteFile(new Request('http://x', { method: 'DELETE' }), {
      params: Promise.resolve({ module: 'drawings', id: RECORD, file: FILE_ID }),
    });
    expect(res.status).toBe(200);
    expect(fake.tables.record_attachments).toHaveLength(0);
  });
});

describe('the company logo', () => {
  const logoPost = (head: Uint8Array) => {
    const form = new FormData();
    form.append('logo', new File([head as BlobPart], 'logo.png', { type: 'image/png' }));
    return uploadLogo(new Request('http://x/api/company/logo', { method: 'POST', body: form }));
  };

  it('refuses a picture too large to print, however small the file', async () => {
    signedIn({});
    expect((await logoPost(png(20000, 20000))).status).toBe(400);
  });

  it('accepts an ordinary logo', async () => {
    signedIn({});
    expect((await logoPost(png(1200, 400))).status).toBe(200);
  });
});
