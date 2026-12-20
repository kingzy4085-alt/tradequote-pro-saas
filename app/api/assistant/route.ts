import { jsonError, readJson, requireApi } from '@/lib/api';
import { ChatRequest, SYSTEM_PROMPT, assistantTools, capHistory, contextPrompt, runAssistantTool, type AssistantToolContext } from '@/lib/assistant';
import { streamGeminiWithTools, streamGroqWithTools, type AssistantToolDef } from '@/lib/assistant-provider';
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
    'App tools are connected for this user: use them for company records, prices, labour rates and calculator sizes instead of guessing, and only report what the tool results show. Use web search only to confirm current code editions and public facts.',
  ].join('\n\n');

  const history = capHistory(input.data.messages);
  const messages = [{ role: 'system' as const, content: systemText }, ...history.map((m) => ({ role: m.role, content: m.content }))];

  const tools = assistantTools(ctx.role) as unknown as AssistantToolDef[];
  const toolContext: AssistantToolContext = {
    supabase: ctx.supabase,
    role: ctx.role,
    companyId: ctx.company.id,
    province: ctx.company.province,
  };
  const runTool = (name: string, input: unknown) => runAssistantTool(toolContext, name, input);

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: object) => controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
      try {
        // 1) Gemini (free tier) with app tools + Google Search, streamed
        if (geminiKey) {
          const outcome = await streamGeminiWithTools({
            apiKey: geminiKey,
            model: env.geminiModel(),
            systemText,
            history,
            tools,
            runTool,
            send,
            signal: request.signal,
          });
          if (outcome !== 'failed') return controller.close();
          if (!groqKey) {
            send({ type: 'error', text: 'The assistant is busy right now. Try again in a minute.' });
            return controller.close();
          }
          // otherwise fall through to Groq
        }

        // 2) Groq backup, same tools
        const outcome = await streamGroqWithTools({
          apiKey: groqKey!,
          model: env.groqModel(),
          messages,
          tools,
          runTool,
          send,
          signal: request.signal,
        });
        if (outcome === 'failed' && !request.signal.aborted) {
          send({ type: 'error', text: 'The assistant is busy right now. Try again in a minute.' });
        }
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

