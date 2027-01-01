import { NextResponse } from 'next/server';
import { z } from 'zod';
import { dbError, jsonError, readJson, requireApi } from '@/lib/api';
import { getModule } from '@/lib/modules';
import { recordIdSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

const proposals = getModule('proposals')!;
const Body = z.object({ paused: z.boolean() });

// Pauses or resumes this proposal's reminders. Every emailed link of it, so the pause stays when it is emailed again.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  if (!recordIdSchema.safeParse(resolvedParams.id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: proposals.write, write: true });
  if (ctx instanceof Response) return ctx;
  let paused: boolean;
  try {
    paused = Body.parse(await readJson(request, 1_000)).paused;
  } catch {
    return jsonError(400, 'Invalid request');
  }
  const { data, error } = await ctx.supabase.from('proposal_follow_ups').update({ paused_at: paused ? new Date().toISOString() : null }).eq('proposal_id', resolvedParams.id).select('share_id');
  if (error) return dbError(error, 'changing the reminders');
  if (!data?.length) return jsonError(404, 'Not found');
  return NextResponse.json({ ok: true });
}
