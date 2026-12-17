import { NextResponse } from 'next/server';
import { jsonError, requireApi } from '@/lib/api';
import { loadRollup } from '@/lib/job-cost';
import { getModule } from '@/lib/modules';
import { recordIdSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

// Every job's budget, actuals, billing and margin, or one job's with ?project=
export async function GET(request: Request) {
  const project = new URL(request.url).searchParams.get('project');
  if (project && !recordIdSchema.safeParse(project).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: getModule('job-costing')!.read });
  if (ctx instanceof Response) return ctx;

  try {
    return NextResponse.json({ data: await loadRollup(ctx.supabase, ctx.role, project ?? undefined) });
  } catch (err) {
    console.error('Job costs could not be loaded', err);
    return jsonError(500, 'Could not load job costs. Try again.');
  }
}
