import { jsonError, readJson, requireApi } from '@/lib/api';
import { ChatRequest, SYSTEM_PROMPT, assistantTools, capHistory, contextPrompt, runAssistantTool } from '@/lib/assistant';
import { streamGeminiTools, streamGroqTools } from '@/lib/assistant-providers';
import { env } from '@/lib/env';
import { assistantSystemPrompt } from '@/lib/assistant-system-prompt';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(request: Request) {
  const ctx = await requireApi({ minRank: 1 });
  if (ctx instanceof Response) return ctx;

  let input;
  try {
    input = ChatRequest.safeParse(await readJson(request, 400_000));
  } catch {
    return jsonError(400, 'Invalid request');
  }
  if (!input.success) return jsonError(400, input.error.issues[0]?.message ?? 'Invalid request');

  const { data: userAllowed, error: userLimitError } = await ctx.supabase.rpc('consume_user_rate_limit', { p_bucket: 'ai' });
  if (userLimitError) {
    console.error('Per-user assistant rate limit check failed', userLimitError);
    return jsonError(503, 'Could not check your assistant allowance. Try again shortly.');
  }
  if (userAllowed === false) return jsonError(429, 'You have used a lot of assistant requests this hour. Try again later.');

  let geminiKey: string | undefined;
  let groqKey: string | undefined;
  try { geminiKey = env.geminiApiKey(); } catch { geminiKey = undefined; }
  try { groqKey = env.groqApiKey(); } catch { groqKey = undefined; }
  if (!geminiKey && !groqKey) return jsonError(503, 'The AI Assistant is not configured yet.');

  const { data: usage, error: usageError } = await ctx.supabase
    .rpc('consume_ai_message')
    .single<{ allowed: boolean; used: number; daily_limit: number }>();
  if (usageError || !usage) {
    console.error('AI usage check failed', usageError);
    return jsonError(500, 'Could not check your assistant allowance');
  }
  if (!usage.allowed) {
    return jsonError(
      429,
      usage.daily_limit === 0
        ? 'The assistant is available on an active trial or subscription.'
        : 'Daily assistant question limit reached. Resets at midnight.'
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const systemText = [
    assistantSystemPrompt({ companyName: ctx.company.name, province: ctx.company.province, role: ctx.role, today }),
    SYSTEM_PROMPT,
    contextPrompt({ companyName: ctx.company.name, province: ctx.company.province, role: ctx.role, today }),
    'App tools are connected: use search_company_records for company records, lookup_costs/labour_rates for pricing (when offered), and run_calculator for sizes/quantities. Only claim a lookup when tool results are present.',
  ].join('\n\n');

  const history = capHistory(input.data.messages);
  const tools = assistantTools(ctx.role);
  const runTool = (name: string, toolInput: unknown) =>
    runAssistantTool({ supabase: ctx.supabase, role: ctx.role, companyId: ctx.company.id, province: ctx.company.province }, name, toolInput);

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: object) => controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
      try {
        if (geminiKey) {
          const outcome = await streamGeminiTools({ key: geminiKey, model: env.geminiModel(), systemText, history, tools, runTool, signal: request.signal, send });
          if (outcome !== 'failed') return controller.close();
          if (!groqKey) {
            send({ type: 'error', text: 'The assistant is busy right now. Try again in a minute.' });
            return controller.close();
          }
        }
        const outcome = await streamGroqTools({ key: groqKey!, model: env.groqModel(), systemText, history, tools, runTool, signal: request.signal, send });
        if (outcome === 'failed') send({ type: 'error', text: 'The assistant is busy right now. Try again in a minute.' });
      } catch (err) {
        if (!request.signal.aborted) {
          console.error('Assistant failed', err);
          send({ type: 'error', text: 'The assistant could not answer. Try again.' });
        }
      }
      controller.close();
    },
  });

  return new Response(body, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    },
  });
}




