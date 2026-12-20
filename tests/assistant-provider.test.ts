// The assistant provider loops: Gemini and Groq must actually call the app tools,
// feed results back, stream status/text, and stop. Fake fetch, no network.
import { describe, expect, it, vi } from 'vitest';
import { geminiSchema, geminiTools, groqTools, streamGeminiWithTools, streamGroqWithTools, type AssistantToolDef } from '@/lib/assistant-provider';

const TOOLS: AssistantToolDef[] = [
  {
    name: 'lookup_costs',
    description: 'Prices',
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 15 } },
      required: ['query'],
      additionalProperties: false,
    },
  },
];

const sse = (chunks: string[]) =>
  new Response(chunks.map((c) => `data: ${c}\n\n`).join(''), { headers: { 'Content-Type': 'text/event-stream' } });

const geminiText = (text: string) => JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] });
const geminiCall = (name: string, args: object) =>
  JSON.stringify({ candidates: [{ content: { parts: [{ functionCall: { name, args } }] } }] });

describe('tool conversion', () => {
  it('gemini schema uppercases types and drops additionalProperties', () => {
    const tools = geminiTools(TOOLS) as { functionDeclarations?: { parameters: Record<string, unknown> }[] }[];
    const params = tools[0].functionDeclarations![0].parameters;
    expect(params.type).toBe('OBJECT');
    expect(params).not.toHaveProperty('additionalProperties');
    expect((params.properties as Record<string, { type: string }>).limit.type).toBe('INTEGER');
    expect(tools[1]).toEqual({ google_search: {} });
    expect(geminiSchema({ type: 'string' })).toEqual({ type: 'STRING' });
  });
  it('groq tools use the OpenAI function shape', () => {
    expect(groqTools(TOOLS)).toEqual([
      { type: 'function', function: { name: 'lookup_costs', description: 'Prices', parameters: TOOLS[0].input_schema } },
    ]);
  });
});

describe('gemini tool loop', () => {
  it('calls the tool, feeds the result back, streams status then answer', async () => {
    const bodies: Record<string, unknown>[] = [];
    const fetchFn = vi.fn(async (_url: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return bodies.length === 1 ? sse([geminiCall('lookup_costs', { query: '14/2' })]) : sse([geminiText('It costs $1.20/m.')]);
    });
    const events: Record<string, unknown>[] = [];
    const runTool = vi.fn(async () => ({ content: JSON.stringify({ items: [{ unitCost: 1.2 }] }), isError: false }));
    const outcome = await streamGeminiWithTools({
      fetchFn: fetchFn as never,
      apiKey: 'test',
      model: 'm',
      systemText: 'sys',
      history: [{ role: 'user', content: 'price 14/2' }],
      tools: TOOLS,
      runTool,
      send: (e) => events.push(e as Record<string, unknown>),
    });
    expect(outcome).toBe('done');
    expect(runTool).toHaveBeenCalledWith('lookup_costs', { query: '14/2' });
    expect(events).toEqual([
      { type: 'status', text: 'Checking prices…' },
      { type: 'text', text: 'It costs $1.20/m.' },
      { type: 'done' },
    ]);
    const second = bodies[1] as { contents: { role: string; parts: Record<string, unknown>[] }[] };
    expect(second.contents.at(-1)?.parts[0]).toMatchObject({
      functionResponse: { name: 'lookup_costs', response: { result: { items: [{ unitCost: 1.2 }] }, isError: false } },
    });
  });

  it('drops google_search and retries once on a 400, keeping tools', async () => {
    let calls = 0;
    const fetchFn = vi.fn(async (_url: unknown, init?: RequestInit) => {
      calls++;
      if (calls === 1) return new Response('bad tool combo', { status: 400 });
      const body = JSON.parse(String(init?.body)) as { tools: Record<string, unknown>[] };
      expect(body.tools).toHaveLength(1);
      expect(body.tools[0]).toHaveProperty('functionDeclarations');
      return sse([geminiText('ok')]);
    });
    const outcome = await streamGeminiWithTools({
      fetchFn: fetchFn as never, apiKey: 't', model: 'm', systemText: 's',
      history: [{ role: 'user', content: 'hi' }], tools: TOOLS,
      runTool: async () => ({ content: '{}', isError: false }), send: () => {},
    });
    expect(outcome).toBe('done');
    expect(calls).toBe(2);
  });

  it('forces a final answer after the tool rounds run out', async () => {
    const bodies: Record<string, unknown>[] = [];
    const fetchFn = vi.fn(async (_url: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return bodies.length <= 4 ? sse([geminiCall('lookup_costs', { query: 'x' })]) : sse([geminiText('final')]);
    });
    const runTool = vi.fn(async () => ({ content: '{}', isError: false }));
    const outcome = await streamGeminiWithTools({
      fetchFn: fetchFn as never, apiKey: 't', model: 'm', systemText: 's',
      history: [{ role: 'user', content: 'hi' }], tools: TOOLS, runTool, send: () => {},
    });
    expect(outcome).toBe('done');
    expect(runTool).toHaveBeenCalledTimes(4);
    expect(bodies.at(-1)).toMatchObject({ toolConfig: { functionCallingConfig: { mode: 'NONE' } } });
  });
});

describe('groq tool loop', () => {
  it('accumulates streamed tool calls, runs them, answers', async () => {
    const bodies: Record<string, unknown>[] = [];
    const fetchFn = vi.fn(async (_url: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      if (bodies.length === 1) {
        return sse([
          JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'lookup_costs', arguments: '{"que' } }] } }] }),
          JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'ry":"14/2"}' } }] } }] }),
          '[DONE]',
        ]);
      }
      return sse([JSON.stringify({ choices: [{ delta: { content: 'Priced.' } }] }), '[DONE]']);
    });
    const events: Record<string, unknown>[] = [];
    const runTool = vi.fn(async () => ({ content: '{"items":[]}', isError: false }));
    const outcome = await streamGroqWithTools({
      fetchFn: fetchFn as never, apiKey: 't', model: 'm',
      messages: [{ role: 'user', content: 'price it' }], tools: TOOLS, runTool,
      send: (e) => events.push(e as Record<string, unknown>),
    });
    expect(outcome).toBe('done');
    expect(runTool).toHaveBeenCalledWith('lookup_costs', { query: '14/2' });
    expect(events.map((e) => e.type)).toEqual(['status', 'text', 'done']);
    const second = bodies[1] as { messages: Record<string, unknown>[]; tool_choice: string };
    expect(second.messages.at(-1)).toMatchObject({ role: 'tool', tool_call_id: 'c1', content: '{"items":[]}' });
    expect(second.tool_choice).toBe('auto');
  });

  it('reports failed when the provider errors before any text', async () => {
    const outcome = await streamGroqWithTools({
      fetchFn: (async () => new Response('nope', { status: 503 })) as never,
      apiKey: 't', model: 'm', messages: [{ role: 'user', content: 'hi' }], tools: TOOLS,
      runTool: async () => ({ content: '{}', isError: false }), send: () => {},
    });
    expect(outcome).toBe('failed');
  });
});
