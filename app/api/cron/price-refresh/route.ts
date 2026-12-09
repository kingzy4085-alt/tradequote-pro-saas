// app/api/cron/price-refresh/route.ts
// Runs on the 1st and 15th (vercel.json: { "path": "/api/cron/price-refresh", "schedule": "0 12 1,15 * *" }).
// Asks Gemini (free tier, GEMINI_API_KEY) with Google Search to re-check each package's Western Canada price with web search, then:
//   - change under AUTO_APPLY_PCT with at least one source  -> applied automatically
//   - bigger change                                          -> waits in price_update_queue for the owner
//   - no source                                              -> rejected
// Company overrides are never touched. Every change is written to price_history.
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { requireCron } from '@/lib/cron';

export const maxDuration = 300;
const AUTO_APPLY_PCT = 10;
const BATCH = 10; // packages per AI call

type Proposal = { code: string; low: number; typical: number; high: number; sources: string[]; notes?: string };

async function askAI(packages: { code: string; name: string; typical: number }[]): Promise<Proposal[]> {
  const prompt = `You are pricing contractor job packages for Western Canada (BC, AB, SK, MB), CAD, installed, before tax.
For each package, search the web for CURRENT prices (this year or last) and return low/typical/high.
Only use URLs you actually opened. If you cannot find a source, keep the current typical and return an empty sources list.
Return ONLY a JSON array: [{"code","low","typical","high","sources":[url],"notes"}].
Packages: ${JSON.stringify(packages)}`;
  // Google Gemini (free tier) with Google Search grounding. Uses GEMINI_API_KEY.
  const model = process.env.PRICE_AI_MODEL ?? 'gemini-3.8-flash';
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY!, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      tools: [{ google_search: {} }],
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}`);
  const data = await res.json();
  const text: string = (data.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('');
  const cleaned = text.replace(/```json\s*|```/gi, '').trim();
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('No JSON array found in Gemini response');
  }
  const json = cleaned.slice(start, end + 1);
  return JSON.parse(json);
}

export async function GET(req: Request) {
  const denied = requireCron(req);
  if (denied) return denied;
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data: run } = await db.from('price_refresh_runs').insert({}).select('id').single();
  let proposals = 0, auto = 0, queued = 0;
  try {
    const { data: pk, error } = await db
      .from('trade_packages')
      .select('code, name, price_benchmarks!inner(typical, province_code)')
      .eq('price_benchmarks.province_code', 'WEST');
    if (error) throw error;
    const list = (pk ?? []).map((p: any) => ({ code: p.code, name: p.name, typical: p.price_benchmarks[0].typical }));

    for (let i = 0; i < list.length; i += BATCH) {
      const batch = list.slice(i, i + BATCH);
      let results: Proposal[] = [];
      try { results = await askAI(batch); } catch (e) { console.error('price-refresh batch failed', e); continue; }

      for (const r of results) {
        const current = batch.find((b) => b.code === r.code);
        if (!current || !r.typical || !r.sources?.length) continue; // no source = no change
        const change = ((r.typical - current.typical) / current.typical) * 100;
        if (Math.abs(change) < 0.5) continue;
        proposals++;
        const { data: q } = await db.from('price_update_queue').insert({
          package_code: r.code, province_code: 'WEST',
          proposed_low: r.low, proposed_typical: r.typical, proposed_high: r.high,
          sources: r.sources, ai_model: process.env.PRICE_AI_MODEL ?? 'gemini', ai_notes: r.notes, change_pct: Math.round(change * 10) / 10,
        }).select('id').single();
        if (q && Math.abs(change) < AUTO_APPLY_PCT) {
          const { error: e2 } = await db.rpc('apply_price_update', { p_queue_id: q.id, p_status: 'applied' });
          if (!e2) auto++;
        } else queued++;
      }
    }
    await db.from('price_refresh_runs').update({ finished_at: new Date().toISOString(), proposals, auto_applied: auto, queued }).eq('id', run!.id);
    return NextResponse.json({ ok: true, proposals, auto_applied: auto, queued });
  } catch (e: any) {
    await db.from('price_refresh_runs').update({ finished_at: new Date().toISOString(), error: String(e?.message ?? e) }).eq('id', run!.id);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
