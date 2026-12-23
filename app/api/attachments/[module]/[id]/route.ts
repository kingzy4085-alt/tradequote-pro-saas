import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { dbError, jsonError, readJson, requireApi } from '@/lib/api';
import {
  ATTACHMENTS_BUCKET,
  ATTACHMENT_COLUMNS,
  ATTACHMENT_HEAD_BYTES,
  attachmentFolder,
  attachmentModuleDef,
  checkFileHead,
  fileExtension,
  isDuplicateAttachment,
  parseAttachmentUpload,
  quotedName,
  recordNoun,
  verifyStoredAttachment,
  type AttachmentUpload,
  type StoredObject,
} from '@/lib/attachments';
import { recordIdSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ module: string; id: string }> };

// The files on one drawing, document or vault item. The browser puts a file in storage itself, with
// the user's own session, then posts here to record it. Everything runs as the signed-in user, so
// the database and storage rules (20261113000130_attachments.sql) have the last word. Before a file
// is recorded, this route checks it against what storage actually holds (size and stored type) and
// reads its first bytes, so a program renamed "plan.pdf" cannot be recorded as a PDF: the bucket
// only ever saw the type the uploader claimed.

type Storage = ReturnType<SupabaseClient['storage']['from']>;

/** The object storage holds at this path, or null when there is none. */
async function storedObject(storage: Storage, folder: string, path: string): Promise<{ object: StoredObject | null } | { error: unknown }> {
  const name = path.slice(folder.length);
  const { data, error } = await storage.list(folder.slice(0, -1), { limit: 1000, search: name });
  if (error) return { error };
  const found = ((data ?? []) as StoredObject[]).find((o) => o.name === name);
  return { object: found ?? null };
}

/** Takes an unrecorded file back out of storage. Best effort: the record delete sweeps the folder. */
async function removeUnrecorded(storage: Storage, path: string) {
  const { error } = await storage.remove([path]);
  if (error) console.error('Could not remove an unrecorded attachment from storage', error);
}

/** The first bytes of the stored file, read through a short-lived signed link with a range request. */
async function readHead(storage: Storage, path: string): Promise<Uint8Array | null> {
  const { data: signed, error } = await storage.createSignedUrl(path, 60);
  if (error || !signed?.signedUrl) return null;
  let res: Response;
  try {
    res = await fetch(signed.signedUrl, {
      headers: { Range: `bytes=0-${ATTACHMENT_HEAD_BYTES - 1}` },
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return null;
  }
  if (res.status !== 200 && res.status !== 206) return null;
  if (!res.body) return new Uint8Array(await res.arrayBuffer()).subarray(0, ATTACHMENT_HEAD_BYTES);
  // A server that ignores the range would send the whole file; stop at the head either way
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < ATTACHMENT_HEAD_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.length;
    }
  } catch {
    return null;
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const head = new Uint8Array(Math.min(total, ATTACHMENT_HEAD_BYTES));
  let at = 0;
  for (const chunk of chunks) {
    const take = Math.min(chunk.length, head.length - at);
    head.set(chunk.subarray(0, take), at);
    at += take;
    if (at >= head.length) break;
  }
  return head;
}

export async function GET(_request: Request, { params }: Params) {
  const resolvedParams = await params;
  const mod = attachmentModuleDef(resolvedParams.module);
  if (!mod || !recordIdSchema.safeParse(resolvedParams.id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: mod.read });
  if (ctx instanceof Response) return ctx;

  const { data: record, error: recordError } = await ctx.supabase.from(mod.table).select('id').eq('id', resolvedParams.id).maybeSingle();
  if (recordError) return dbError(recordError, 'loading the files');
  if (!record) return jsonError(404, 'Not found');
  const { data, error } = await ctx.supabase
    .from('record_attachments')
    .select(ATTACHMENT_COLUMNS)
    .eq('module', mod.slug)
    .eq('record_id', resolvedParams.id)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false });
  if (error) return dbError(error, 'loading the files');
  return NextResponse.json({ data: data ?? [] });
}

export async function POST(request: Request, { params }: Params) {
  const resolvedParams = await params;
  const mod = attachmentModuleDef(resolvedParams.module);
  if (!mod || !recordIdSchema.safeParse(resolvedParams.id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: mod.write, write: true });
  if (ctx instanceof Response) return ctx;

  let body: unknown;
  try {
    body = await readJson(request, 5_000);
  } catch (err) {
    return jsonError(err instanceof RangeError ? 413 : 400, err instanceof RangeError ? 'Request too large' : 'Invalid JSON');
  }
  // The folder comes from the session's company and the address, never from the request body
  const folder = attachmentFolder(ctx.company.id, mod.slug, resolvedParams.id);
  const parsed = parseAttachmentUpload(body, folder);
  if (!parsed.ok) return jsonError(400, parsed.error);

  const { data: record, error: recordError } = await ctx.supabase.from(mod.table).select('id').eq('id', resolvedParams.id).maybeSingle();
  if (recordError) return dbError(recordError, `adding a file to this ${recordNoun(mod)}`);
  if (!record) return jsonError(404, 'Not found');

  const storage = ctx.supabase.storage.from(ATTACHMENTS_BUCKET);
  // What storage holds decides the size recorded, and a stored type that disagrees is refused
  const found = await storedObject(storage, folder, parsed.data.path);
  if ('error' in found) return dbError(found.error as { message: string }, `adding a file to this ${recordNoun(mod)}`);
  const verified = verifyStoredAttachment(parsed.data, found.object);
  if (!verified.ok) {
    if (found.object) await removeUnrecorded(storage, parsed.data.path);
    return jsonError(verified.status, verified.error);
  }
  const upload: AttachmentUpload = verified.data;

  // The same name at the same size is already here (the browser checks too; a direct caller may not)
  const { data: existing, error: existingError } = await ctx.supabase
    .from('record_attachments')
    .select('file_name, size_bytes')
    .eq('module', mod.slug)
    .eq('record_id', resolvedParams.id);
  if (existingError) return dbError(existingError, `adding a file to this ${recordNoun(mod)}`);
  if (isDuplicateAttachment((existing ?? []) as { file_name: string; size_bytes: number }[], upload.file_name, upload.size_bytes)) {
    await removeUnrecorded(storage, upload.path);
    return jsonError(409, `${quotedName(upload.file_name)} is already on this record at the same size, so it was not added again. Rename the new copy if it is a different revision.`);
  }

  // The bytes have to agree with the extension. A file that fails is taken back out of storage;
  // a head that cannot be read at all fails closed without deleting, so a retry can still record it.
  const head = await readHead(storage, upload.path);
  if (!head) return jsonError(502, `${quotedName(upload.file_name)} could not be checked. Try again.`);
  const checked = checkFileHead(fileExtension(upload.file_name), head);
  if (!checked.ok) {
    await removeUnrecorded(storage, upload.path);
    return jsonError(400, `${quotedName(upload.file_name)} ${checked.error}. Check the file and try again.`);
  }

  // company_id and created_by come from database defaults tied to the session
  const { data, error } = await ctx.supabase
    .from('record_attachments')
    .insert({ module: mod.slug, record_id: resolvedParams.id, ...upload })
    .select(ATTACHMENT_COLUMNS)
    .single();
  if (error) {
    // Nothing records the file, so it comes back out of storage rather than sitting there as an
    // orphan — except when it is already recorded, where the file is the recorded one.
    if (error.code !== '23505') await removeUnrecorded(storage, upload.path);
    if (error.code === '23505') return jsonError(409, 'That file is already attached.');
    // The rank, company and record were checked above, so what the row rules can still refuse is a file storage doesn't have
    if (error.code === '42501') return jsonError(409, 'The file did not reach storage. Add it again.');
    return dbError(error, `adding a file to this ${recordNoun(mod)}`);
  }
  return NextResponse.json({ data }, { status: 201 });
}
