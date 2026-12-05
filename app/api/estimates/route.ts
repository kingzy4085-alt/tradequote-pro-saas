import { NextResponse } from 'next/server';
import { dbError, jsonError, readJson, requireApi } from '@/lib/api';
import { getModule } from '@/lib/modules';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

const createSchema = z.object({
  title: z.string().trim().min(1).max(300),
});

export async function POST(request: Request) {
  const estimates = getModule('estimates')!;
  const ctx = await requireApi({ minRank: estimates.write, write: true });
  if (ctx instanceof Response) return ctx;

  let body: unknown;
  try {
    body = await readJson(request);
  } catch (error) {
    return jsonError(error instanceof RangeError ? 413 : 400, error instanceof RangeError ? 'Request too large' : 'Invalid JSON');
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? 'Enter an estimate title');

  const { data, error } = await ctx.supabase
    .from('estimate_headers')
    .insert({ company_id: ctx.company.id, title: parsed.data.title, status: 'draft' })
    .select('id')
    .single();
  if (error) return dbError(error, 'creating the estimate');
  return NextResponse.json({ data }, { status: 201 });
}
