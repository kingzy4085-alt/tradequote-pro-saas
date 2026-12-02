import { NextRequest, NextResponse } from 'next/server';
import { requireApi } from '@/lib/api';
import { evaluateAndPersistJobCost } from '@/lib/ops/persistence';
import type { JobCostInput } from '@/lib/jobcosting/engine';

export async function POST(req: NextRequest) {
  const ctx = await requireApi({ minRank: 3, write: true });
  if (ctx instanceof Response) return ctx;

  try {
    const body = (await req.json()) as Partial<JobCostInput> & {
      defaultMarkupPct?: number;
      overtimeMultiplier?: number;
      tradeMultipliers?: Record<string, number>;
      notes?: string;
    };

    const input: JobCostInput = {
      quotedMaterialCost: Number(body.quotedMaterialCost ?? 0),
      quotedLabourHours: Number(body.quotedLabourHours ?? 0),
      baseLabourRate: Number(body.baseLabourRate ?? 85),
      overtimeMultiplier: Number(body.overtimeMultiplier ?? 1.5),
      actualMaterialCost: Number(body.actualMaterialCost ?? 0),
      actualRegularHours: Number(body.actualRegularHours ?? 0),
      actualOvertimeHours: Number(body.actualOvertimeHours ?? 0),
      approvedChangeOrderValue: Number(body.approvedChangeOrderValue ?? 0),
      unbilledExtraHours: Number(body.unbilledExtraHours ?? 0),
      unbilledExtraMaterial: Number(body.unbilledExtraMaterial ?? 0),
      percentComplete: Number(body.percentComplete ?? 0),
      retainagePct: Number(body.retainagePct ?? 10),
    };

    const result = evaluateAndPersistJobCost(input, {
      defaultMarkupPct: body.defaultMarkupPct,
      overtimeMultiplier: body.overtimeMultiplier,
      tradeMultipliers: body.tradeMultipliers,
      notes: body.notes,
    });

    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid job costing payload';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

