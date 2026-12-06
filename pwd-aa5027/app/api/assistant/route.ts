import { NextResponse } from 'next/server';
import { z } from 'zod';

const MessageSchema = z.object({
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string().min(1),
});

const AssistantBodySchema = z.object({
  messages: z.array(MessageSchema).min(1),
});

export async function POST(req: Request) {
  try {
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'XAI_API_KEY is not configured' }, { status: 500 });
    }

    const json = await req.json();
    const parsed = AssistantBodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request payload' }, { status: 400 });
    }

    const model = process.env.XAI_MODEL || process.env.GROK_MODEL || 'grok-4.7';
    const baseUrl = (process.env.XAI_BASE_URL || 'https://api.x.ai/v1').replace(/\/+$/, '');

    const upstream = await fetch(`${baseUrl}/responses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        input: parsed.data.messages,
      }),
      signal: req.signal,
    });

    if (!upstream.ok) {
      const errText = await upstream.text();
      return NextResponse.json(
        { error: errText || 'xAI Grok request failed' },
        { status: upstream.status }
      );
    }

    const data = (await upstream.json()) as {
      output_text?: string;
      output?: Array<{
        type?: string;
        content?: Array<{ type?: string; text?: string }>;
      }>;
    };

    const extractedFromOutput = Array.isArray(data.output)
      ? data.output
          .flatMap((item) => item.content ?? [])
          .map((part) => part.text ?? '')
          .join('')
          .trim()
      : '';

    const reply = (data.output_text || extractedFromOutput || '').trim() || 'No response returned.';
    return NextResponse.json({ reply, text: reply });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected Grok assistant error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}