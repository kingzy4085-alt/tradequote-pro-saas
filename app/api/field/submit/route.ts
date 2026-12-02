import { NextRequest, NextResponse } from 'next/server';
import { requireApi } from '@/lib/api';
import {
  listStoredFieldEntries,
  persistIdempotentFieldEntry,
} from '@/lib/ops/persistence';
import type { IdempotentFieldSubmission } from '@/lib/ops/scale';

export async function GET(req: NextRequest) {
  const ctx = await requireApi({ minRank: 1 });
  if (ctx instanceof Response) return ctx;

  const tenantId = req.nextUrl.searchParams.get('tenantId') ?? undefined;
  const entries = listStoredFieldEntries(tenantId);
  return NextResponse.json({ ok: true, count: entries.length, entries }, { status: 200 });
}

export async function POST(req: NextRequest) {
  const ctx = await requireApi({ minRank: 1, write: true });
  if (ctx instanceof Response) return ctx;

  try {
    const body = (await req.json()) as {
      tenantId?: string;
      module?: IdempotentFieldSubmission<Record<string, unknown>>['module'];
      seed?: string;
      payload?: Record<string, unknown>;
    };

    const tenantId = (body.tenantId ?? '').trim();
    const moduleName = body.module;
    const seed = (body.seed ?? '').trim();

    if (!tenantId || !moduleName || !seed) {
      return NextResponse.json(
        { ok: false, error: 'tenantId, module, and seed are required' },
        { status: 400 }
      );
    }

    const result = persistIdempotentFieldEntry({
      tenantId,
      module: moduleName,
      seed,
      payload: body.payload ?? {},
    });

    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid field submission payload';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
