import { jsonError, readJson, requireApi } from '@/lib/api';
import { ChatRequest, SYSTEM_PROMPT, capHistory, contextPrompt } from '@/lib/assistant';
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
    'In this chat no app tools are connected: never mention tool names or say you looked something up in the app. Use web search only to confirm current code editions and public facts.',
  ].join('\n\n');

  const history = capHistory(input.data.messages);
  const messages = [{ role: 'system' as const, content: systemText }, ...history.map((m) => ({ role: m.role, content: m.content }))];

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: object) => controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));

      // 1) Gemini (free tier) with Google Search, streamed
      if (geminiKey) {
        const outcome = await streamGemini(geminiKey, systemText, history, request.signal, send);
        if (outcome === 'done') return controller.close();
        if (outcome === 'failed-after-text') return controller.close();
        if (!groqKey) {
          send({ type: 'error', text: 'The assistant is busy right now. Try again in a minute.' });
          return controller.close();
        }
        // otherwise fall through to Groq
      }

      // 2) Groq backup
      const apiKey = groqKey!;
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
          send({ type: 'error', text: 'The assistant is busy right now. Try again in a minute.' });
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
        send({ type: 'error', text: 'The assistant could not answer. Try again.' });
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




type Send = (event: object) => void;

/**
 * Streams one answer from Gemini. Returns 'done' when an answer was sent, 'failed-after-text' when it broke
 * part-way (the user already has text, so no backup), and 'failed' when nothing was sent (safe to try Groq).
 */
async function streamGemini(
  key: string,
  systemText: string,
  history: { role: 'user' | 'assistant'; content: string }[],
  signal: AbortSignal,
  send: Send
): Promise<'done' | 'failed' | 'failed-after-text'> {
  let sentText = false;
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel())}:streamGenerateContent?alt=sse`,
      {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemText }] },
          contents: history.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
          tools: [{ google_search: {} }],
          generationConfig: { maxOutputTokens: 4096, temperature: 0.3 },
        }),
        signal,
      }
    );
    if (!res.ok || !res.body) {
      console.error('Gemini error', res.status, (await res.text().catch(() => '')).slice(0, 300));
      return 'failed';
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const sources = new Map<string, string>();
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
        let parsed: any;
        try {
          parsed = JSON.parse(trimmed.slice(5).trim());
        } catch {
          continue;
        }
        const cand = parsed?.candidates?.[0];
        for (const p of cand?.content?.parts ?? []) {
          if (typeof p?.text === 'string' && p.text.length > 0 && !p.thought) {
            sentText = true;
            send({ type: 'text', text: p.text });
          }
        }
        for (const ch of cand?.groundingMetadata?.groundingChunks ?? []) {
          if (ch?.web?.uri && !sources.has(ch.web.uri)) sources.set(ch.web.uri, ch.web.title || ch.web.uri);
        }
      }
    }
    if (!sentText) return 'failed';
    if (sources.size > 0) {
      const list = [...sources.entries()].slice(0, 6).map(([uri, title]) => `- [${title}](${uri})`).join('\n');
      send({ type: 'text', text: `\n\nWeb sources:\n${list}` });
    }
    send({ type: 'done' });
    return 'done';
  } catch (err) {
    if (signal.aborted) return 'failed-after-text';
    console.error('Gemini stream failed', err);
    return sentText ? 'failed-after-text' : 'failed';
  }
}
