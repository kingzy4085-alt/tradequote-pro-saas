import { jsonError, readJson, requireApi } from '@/lib/api';
import { ChatRequest, SYSTEM_PROMPT, capHistory, contextPrompt } from '@/lib/assistant';
import { env } from '@/lib/env';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Streams newline-delimited JSON events to the chat page:
// {type:"text",text} {type:"status",text} {type:"sources",items} {type:"error",text} {type:"done"}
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
        : `Your company has used today's ${usage.daily_limit} assistant questions. The limit resets at midnight.`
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
            max_completion_tokens: 4096,
            messages,
          }),
          signal: request.signal,
        });

        if (!upstream.ok) {
          const errText = await upstream.text().catch(() => '');
          console.error('Groq assistant request failed', upstream.status, errText);
          const msg =
            upstream.status === 429
              ? 'The assistant is busy right now. Try again in a minute.'
              : upstream.status === 401 || upstream.status === 403
                ? 'The assistant is not configured correctly. Contact support.'
                : upstream.status >= 500
                  ? 'The AI service is having trouble. Try again shortly.'
                  : 'Something went wrong while answering.';
          send({ type: 'error', text: msg });
          controller.close();
          return;
        }

        if (!upstream.body) {
          send({ type: 'error', text: 'Something went wrong while answering.' });
          controller.close();
          return;
        }

        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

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
            const parsed = JSON.parse(payload);
            const deltaText = parsed?.choices?.[0]?.delta?.content;
            if (typeof deltaText === 'string' && deltaText.length > 0) {
              send({ type: 'text', text: deltaText });
            }
          }
        }

        send({ type: 'done' });
      } catch (err) {
        if (request.signal.aborted) return controller.close();
        console.error('Assistant request failed', err);
        send({ type: 'error', text: 'Something went wrong while answering.' });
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