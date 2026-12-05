import { jsonError, readJson, requireApi } from '@/lib/api';
import { ChatRequest, SYSTEM_PROMPT, capHistory, contextPrompt } from '@/lib/assistant';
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

  let apiKey: string;
  try {
    apiKey = env.groqApiKey();
  } catch {
    return jsonError(503, 'The AI Assistant is not configured yet.');
  }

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

  const systemText = `${SYSTEM_PROMPT}\n\n${contextPrompt({
    companyName: ctx.company.name,
    province: ctx.company.province,
    role: ctx.role,
    today: new Date().toISOString().slice(0, 10),
  })}`;

  const messages = [
    { role: 'system' as const, content: systemText },
    ...capHistory(input.data.messages).map((m) => ({ role: m.role, content: m.content })),
  ];

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: object) => controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
      try {
        const upstream = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: env.groqModel(),
            stream: true,
            max_completion_tokens: 2048,
            messages,
          }),
          signal: request.signal,
        });

        if (!upstream.ok) {
          const errText = await upstream.text().catch(() => '');
          console.error('Groq error', upstream.status, errText);
          send({ type: 'error', text: `Groq ${upstream.status}: ${errText.slice(0, 180) || 'Request failed'}` });
          controller.close();
          return;
        }

        const reader = upstream.body?.getReader();
        if (!reader) {
          send({ type: 'error', text: 'Empty stream from Groq.' });
          controller.close();
          return;
        }

        const decoder = new TextDecoder();
        let buffer = '';
        let sentText = false;
        let sawData = false;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const payload = trimmed.slice(5).trim();
            if (payload === '[DONE]') continue;
            sawData = true;
            const parsed = JSON.parse(payload);
            const errMsg = parsed?.error?.message;
            if (typeof errMsg === 'string' && errMsg.length > 0) {
              send({ type: 'error', text: errMsg });
              controller.close();
              return;
            }
            const d = parsed?.choices?.[0]?.delta;
            const delta = d?.content ?? d?.reasoning ?? d?.reasoning_content;
            if (typeof delta === 'string' && delta.length > 0) {
              sentText = true;
              send({ type: 'text', text: delta });
            }
          }
        }
        if (!sentText) {
          send({
            type: 'error',
            text: sawData
              ? 'Groq stream ended without text content (check GROQ_MODEL or model output).'
              : 'Groq returned an empty stream.'
          });
          controller.close();
          return;
        }
        send({ type: 'done' });
      } catch (err) {
        if (request.signal.aborted) return controller.close();
        console.error('Assistant failed', err);
        send({ type: 'error', text: err instanceof Error ? err.message : 'Request failed.' });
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


