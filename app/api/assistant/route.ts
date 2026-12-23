import { jsonError, readJson, requireApi } from '@/lib/api';
import { ChatRequest, SYSTEM_PROMPT, assistantTools, capHistory, contextPrompt, runAssistantTool, sanitizeHistory } from '@/lib/assistant';
import { deterministicAnswer } from '@/lib/assistant-deterministic';
import { streamGeminiTools, streamGroqTools } from '@/lib/assistant-providers';
import { env } from '@/lib/env';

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

  // Deterministic first: records/pricing/calculator questions are answered
  // straight from the tools, before any provider (and before the daily AI
  // allowance is consumed). Provider outages/rate limits ("assistant is
  // busy") can no longer block them, and only the latest question is read,
  // so a stale earlier question is never answered instead.
  const cleanHistory = sanitizeHistory(input.data.messages);
  const latest = [...cleanHistory].reverse().find((m) => m.role === 'user')?.content ?? '';
  if (!latest) return jsonError(400, 'Ask a question first.');
  const toolContext = { supabase: ctx.supabase, role: ctx.role, companyId: ctx.company.id, province: ctx.company.province };
  // A deterministic lookup that throws must not take the whole assistant down:
  // fall through to the providers, which can still answer (or fail cleanly).
  let deterministic: string | null = null;
  if (latest) {
    try {
      deterministic = await deterministicAnswer(toolContext, latest);
    } catch (err) {
      console.error('Deterministic assistant answer failed; falling through to providers', err);
    }
  }
  if (deterministic) {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(encoder.encode(JSON.stringify({ type: 'text', text: deterministic }) + '\n'));
        controller.enqueue(encoder.encode(JSON.stringify({ type: 'done' }) + '\n'));
        controller.close();
      },
    });
    return new Response(body, {
      headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' },
    });
  }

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
  // One system prompt only: stacking duplicate prompts bloats every round,
  // slows providers into busy/timeout failures, and invites instruction leaks.
  const systemText = [
    SYSTEM_PROMPT,
    contextPrompt({ companyName: ctx.company.name, province: ctx.company.province, role: ctx.role, today }),
  ].join('\n\n');

  const history = capHistory(cleanHistory);
  const tools = assistantTools(ctx.role);
  const runTool = (name: string, toolInput: unknown) => runAssistantTool(toolContext, name, toolInput);

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: object) => controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
      // One wall-clock budget across both providers and any retry, so a slow
      // primary cannot leave the user staring at "Thinking…" for minutes.
      const deadline = Date.now() + 110_000;
      const left = () => Math.max(0, deadline - Date.now());
      // Show the cost cap working: the daily allowance this question consumed.
      send({ type: 'usage', used: usage.used, limit: usage.daily_limit });
      try {
        if (geminiKey) {
          const outcome = await streamGeminiTools({ key: geminiKey, model: env.geminiModel(), systemText, history, tools, runTool, signal: request.signal, send, deadlineMs: Math.min(70_000, left()) });
          if (outcome === 'done') return controller.close();
          // Text already reached the user, or the user pressed Stop: a second
          // provider would duplicate the answer or answer a cancelled question.
          if (outcome === 'failed-after-text' || request.signal.aborted) return controller.close();
          if (!groqKey) {
            send({ type: 'error', text: 'The assistant is busy right now. Try again in a minute.' });
            return controller.close();
          }
        }
        let outcome = await streamGroqTools({ key: groqKey!, model: env.groqModel(), systemText, history, tools, runTool, signal: request.signal, send, deadlineMs: left() });
        if (outcome === 'failed' && !request.signal.aborted && left() > 20_000) { // never retry a 429 immediately
          outcome = await streamGroqTools({ key: groqKey!, model: env.groqModel(), systemText, history, tools, runTool, signal: request.signal, send, deadlineMs: left() });
        }
        if (outcome !== 'done') send({ type: 'error', text: 'The assistant is busy right now. Try again in a minute.' });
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




