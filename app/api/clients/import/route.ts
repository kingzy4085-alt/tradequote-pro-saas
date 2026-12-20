import { NextResponse } from 'next/server';
import { z } from 'zod';
import { dbError, jsonError, readJson, requireApi } from '@/lib/api';
import { CLIENT_IMPORT_MAX_CHARS, importableClients, previewClientImport } from '@/lib/client-import';
import { getModule } from '@/lib/modules';

export const dynamic = 'force-dynamic';

const Body = z.object({ csv: z.string().max(CLIENT_IMPORT_MAX_CHARS), confirm: z.boolean().default(false) });

/**
 * Import clients from a CSV, in two steps. Without `confirm` this only previews: what
 * would be created, skipped as a duplicate, or refused, row by row. With `confirm` the
 * preview is worked out again against the clients that exist now and only its ready
 * rows are inserted — duplicates are skipped, never merged or overwritten, and no
 * email is sent to anyone. Company and author come from database defaults (RLS).
 */
export async function POST(request: Request) {
  const crm = getModule('crm')!;
  const ctx = await requireApi({ minRank: crm.read });
  if (ctx instanceof Response) return ctx;

  let parsed;
  try {
    parsed = Body.safeParse(await readJson(request, CLIENT_IMPORT_MAX_CHARS + 5_000));
  } catch {
    return jsonError(400, 'That file is too large to import at once. Split it and import in parts.');
  }
  if (!parsed.success) return jsonError(400, 'Paste or choose a CSV file first.');
  const { csv, confirm } = parsed.data;
  // Previewing writes nothing, so a read-only or lapsed company may still see it.
  // Confirming writes, so it goes through the same write gate as every other write
  // route: write rank for the module, and a live trial/subscription.
  if (confirm) {
    const writer = await requireApi({ minRank: crm.write, write: true });
    if (writer instanceof Response) return writer;
  }

  const { data: existing, error: readError } = await ctx.supabase
    .from('crm')
    .select('title, email, phone, project_site')
    .limit(5000);
  if (readError) return dbError(readError, 'checking your existing clients');

  const preview = previewClientImport(csv, existing ?? []);
  if (!confirm || preview.fileError) return NextResponse.json({ preview, imported: 0 });

  const ready = importableClients(preview);
  if (!ready.length) return NextResponse.json({ preview, imported: 0 });
  const { data, error } = await ctx.supabase.from('crm').insert(ready).select('id');
  if (error) return dbError(error, 'importing those clients');
  return NextResponse.json({ preview, imported: data?.length ?? 0 }, { status: 201 });
}
