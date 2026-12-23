import { NextResponse } from 'next/server';
import { dbError, jsonError, requireApi } from '@/lib/api';
import {
  ATTACHMENTS_BUCKET,
  ATTACHMENT_LINK_SECONDS,
  attachmentFolder,
  attachmentModuleDef,
  attachmentType,
  fileExtension,
  shouldForceDownload,
  storageRemoveConfirmed,
  storedExtension,
  withDownloadName,
} from '@/lib/attachments';
import { recordIdSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ module: string; id: string; file: string }> };

const NO_STORE = { 'Cache-Control': 'private, no-store' };

// Opens one file through a short-lived signed link made for this request, and deletes one file.
// Runs as the signed-in user, so storage only signs a file their rank may read.
export async function GET(request: Request, { params }: Params) {
  const resolvedParams = await params;
  const mod = attachmentModuleDef(resolvedParams.module);
  if (!mod || !recordIdSchema.safeParse(resolvedParams.id).success || !recordIdSchema.safeParse(resolvedParams.file).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: mod.read });
  if (ctx instanceof Response) return ctx;

  const { data: row, error } = await ctx.supabase
    .from('record_attachments')
    .select('path, file_name, content_type')
    .eq('id', resolvedParams.file)
    .eq('module', mod.slug)
    .eq('record_id', resolvedParams.id)
    .maybeSingle();
  if (error) return dbError(error, 'opening the file');
  if (!row) return jsonError(404, 'That file could not be found. It may have been deleted.');
  const file = row as { path: string; file_name: string; content_type: string };
  // Only sign a file that sits where this record's files sit, under the name and type it was
  // recorded with. Row and storage rules already hold this; a row that somehow doesn't is not signed.
  const folder = attachmentFolder(ctx.company.id, mod.slug, resolvedParams.id);
  const ext = storedExtension(folder, file.path);
  if (!ext || ext !== fileExtension(file.file_name) || attachmentType(ext)?.contentType !== file.content_type) {
    return jsonError(404, 'That file could not be found. It may have been deleted.');
  }

  const { data: signed, error: signError } = await ctx.supabase.storage.from(ATTACHMENTS_BUCKET).createSignedUrl(file.path, ATTACHMENT_LINK_SECONDS);
  if (signError || !signed?.signedUrl) {
    console.error('Could not sign an attachment link', signError);
    return jsonError(404, 'That file could not be opened. It may have been deleted from storage.');
  }
  const query = new URL(request.url).searchParams;
  // Pictures and PDFs open in the browser; everything else saves under its own name, download
  // parameter or not, so a text or drawing file is never rendered as a page. The signed link
  // itself is a bearer link for ATTACHMENT_LINK_SECONDS: anyone holding it can open the file.
  const url = query.get('download') === '1' || shouldForceDownload(file.content_type) ? withDownloadName(signed.signedUrl, file.file_name) : signed.signedUrl;
  if (query.get('json') === '1') return NextResponse.json({ data: { url } }, { headers: NO_STORE });
  return NextResponse.redirect(url, { status: 302, headers: NO_STORE });
}

export async function DELETE(_request: Request, { params }: Params) {
  const resolvedParams = await params;
  const mod = attachmentModuleDef(resolvedParams.module);
  if (!mod || !recordIdSchema.safeParse(resolvedParams.id).success || !recordIdSchema.safeParse(resolvedParams.file).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: mod.remove, write: true });
  if (ctx instanceof Response) return ctx;

  const { data: row, error } = await ctx.supabase
    .from('record_attachments')
    .select('id, path')
    .eq('id', resolvedParams.file)
    .eq('module', mod.slug)
    .eq('record_id', resolvedParams.id)
    .maybeSingle();
  if (error) return dbError(error, 'deleting the file');
  if (!row) return jsonError(404, 'Not found');
  const file = row as { id: string; path: string };

  // The file first, while its row still says it exists: if storage fails, both stay and a retry works.
  // Storage answers a refused remove with an empty list and no error, so the list is checked: a file
  // that is still there keeps its row rather than becoming an orphan nobody can see or delete.
  const storage = ctx.supabase.storage.from(ATTACHMENTS_BUCKET);
  const { data: removed, error: storageError } = await storage.remove([file.path]);
  if (storageError) {
    console.error('Could not remove an attachment from storage', storageError);
    return jsonError(502, 'The file could not be deleted. Try again.');
  }
  if (!storageRemoveConfirmed(removed as { name: string }[] | null, file.path)) {
    const folder = attachmentFolder(ctx.company.id, mod.slug, resolvedParams.id);
    const name = file.path.slice(folder.length);
    const { data: listed, error: listError } = await storage.list(folder.slice(0, -1), { limit: 1000, search: name });
    if (listError || (listed ?? []).some((o) => o.name === name)) {
      if (listError) console.error('Could not check an attachment in storage', listError);
      return jsonError(502, 'The file could not be deleted. Try again.');
    }
    // Already gone from storage: deleting the row finishes the job
  }
  const { data: gone, error: deleteError } = await ctx.supabase.from('record_attachments').delete().eq('id', file.id).select('id');
  if (deleteError) return dbError(deleteError, 'deleting the file');
  if (!gone?.length) return jsonError(404, 'Not found');
  return NextResponse.json({ ok: true });
}
