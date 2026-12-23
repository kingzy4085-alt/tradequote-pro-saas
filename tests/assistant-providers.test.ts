import { describe, expect, it, vi } from 'vitest';
import { geminiTools, groqTools, streamGeminiTools, streamGroqTools } from '@/lib/assistant-providers';
import { assistantTools } from '@/lib/assistant';

const jsonRes = (data: unknown) => ({ ok: true, status: 200, json: async () => data, text: async () => '' }) as Response;
const base = { key: 'k', model: 'm', systemText: 'sys', history: [{ role: 'user' as const, content: 'draft estimates?' }], signal: new AbortController().signal };

describe('tool conversion', () => {
  it('converts role-gated tools for both providers, crew gets no costing', () => {
    const crew = assistantTools('electrician');
    expect(geminiTools(crew)[0].functionDeclarations.map((t: any) => t.name)).toEqual(['search_company_records', 'run_calculator']);
    expect(groqTools(crew).map((t: any) => t.function.name)).toEqual(['search_company_records', 'run_calculator']);
    expect(groqTools(assistantTools('owner')).map((t: any) => t.function.name)).toContain('lookup_costs');
  });
});

describe('Gemini tool loop', () => {
  it('executes functionCall, sends status, returns final text with tool result in contents', async () => {
    const bodies: any[] = [];
    const fetchFn = vi.fn(async (_url: string, init: any) => {
      bodies.push(JSON.parse(init.body));
      return bodies.length === 1
        ? jsonRes({ candidates: [{ content: { parts: [{ functionCall: { name: 'search_company_records', args: { module: 'estimates', status: 'Draft' } } }] } }] })
        : jsonRes({ candidates: [{ content: { parts: [{ text: 'You have 1 draft.' }] } }] });
    });
    const events: any[] = [];
    const runTool = vi.fn(async () => ({ content: JSON.stringify({ total_matching: 1 }), isError: false }));
    const outcome = await streamGeminiTools({ ...base, tools: assistantTools('owner'), runTool, send: (e) => events.push(e), fetchFn: fetchFn as never });
    expect(outcome).toBe('done');
    expect(runTool).toHaveBeenCalledWith('search_company_records', { module: 'estimates', status: 'Draft' });
    expect(events).toContainEqual({ type: 'status', text: 'Searching your records…' });
    expect(events).toContainEqual({ type: 'text', text: 'You have 1 draft.' });
    expect(JSON.stringify(bodies[1].contents)).toContain('functionResponse');
    expect(JSON.stringify(bodies[0].tools)).toContain('lookup_costs');
  });

  it('fails (fallback-safe) on provider error before text', async () => {
    const fetchFn = vi.fn(async () => ({ ok: false, status: 500, text: async () => 'err' }) as Response);
    const outcome = await streamGeminiTools({ ...base, tools: assistantTools('owner'), runTool: async () => ({ content: '{}', isError: false }), send: () => {}, fetchFn: fetchFn as never });
    expect(outcome).toBe('failed');
  });
});

describe('Groq tool loop', () => {
  it('executes tool_calls and appends tool message', async () => {
    const bodies: any[] = [];
    const fetchFn = vi.fn(async (_url: string, init: any) => {
      bodies.push(JSON.parse(init.body));
      return bodies.length === 1
        ? jsonRes({ choices: [{ message: { content: null, tool_calls: [{ id: 'c1', function: { name: 'run_calculator', arguments: '{"id":"voltage-drop"}' } }] } }] })
        : jsonRes({ choices: [{ message: { content: 'Answer.' } }] });
    });
    const events: any[] = [];
    const runTool = vi.fn(async () => ({ content: '{"summary":"ok"}', isError: false }));
    const outcome = await streamGroqTools({ ...base, tools: assistantTools('electrician'), runTool, send: (e) => events.push(e), fetchFn: fetchFn as never });
    expect(outcome).toBe('done');
    expect(runTool).toHaveBeenCalledWith('run_calculator', { id: 'voltage-drop' });
    expect(bodies[1].messages.at(-1)).toMatchObject({ role: 'tool', tool_call_id: 'c1' });
    expect(JSON.stringify(bodies[0].tools)).not.toContain('lookup_costs');
  });
});

describe('blocker regressions', () => {
  it('never streams pre-tool narration / internal instruction', async () => {
    let n = 0;
    const fetchFn = vi.fn(async () => (++n === 1
      ? jsonRes({ candidates: [{ content: { parts: [{ text: 'I must use search_company_records per internal instruction' }, { functionCall: { name: 'search_company_records', args: { module: 'estimates' } } }] } }] })
      : jsonRes({ candidates: [{ content: { parts: [{ text: 'No draft estimates.' }] } }] })));
    const events: any[] = [];
    const outcome = await streamGeminiTools({ ...base, tools: assistantTools('owner'), runTool: async () => ({ content: '{"total_matching":0}', isError: false }), send: (e) => events.push(e), fetchFn: fetchFn as never });
    expect(outcome).toBe('done');
    expect(JSON.stringify(events)).not.toContain('search_company_records');
    expect(events).toContainEqual({ type: 'text', text: 'No draft estimates.' });
  });
  it('gemini failure after tool round is fallback-safe failed, no text sent', async () => {
    let n = 0;
    const fetchFn = vi.fn(async () => (++n === 1
      ? jsonRes({ candidates: [{ content: { parts: [{ text: 'checking lookup_costs' }, { functionCall: { name: 'lookup_costs', args: { query: 'breaker' } } }] } }] })
      : ({ ok: false, status: 503, text: async () => 'busy' }) as Response));
    const events: any[] = [];
    const outcome = await streamGeminiTools({ ...base, tools: assistantTools('owner'), runTool: async () => ({ content: '[]', isError: false }), send: (e) => events.push(e), fetchFn: fetchFn as never });
    expect(outcome).toBe('failed');
    expect(events.filter((e) => e.type === 'text')).toEqual([]);
  });
  it('groq schemas strip additionalProperties', () => {
    expect(JSON.stringify(groqTools(assistantTools('owner')))).not.toContain('additionalProperties');
  });
});

describe('cost caps and provider failure modes', () => {
  it('caps total tool executions and dedupes identical calls', async () => {
    let n = 0;
    const calls = Array.from({ length: 12 }, (_, i) => ({ functionCall: { name: 'lookup_costs', args: { query: i < 2 ? 'same' : `q${i}` } } }));
    const fetchFn = vi.fn(async () => (++n === 1
      ? jsonRes({ candidates: [{ content: { parts: calls } }] })
      : jsonRes({ candidates: [{ content: { parts: [{ text: 'Done.' }] } }] })));
    const runTool = vi.fn(async () => ({ content: '{"items":[]}', isError: false }));
    const outcome = await streamGeminiTools({ ...base, tools: assistantTools('owner'), runTool, send: () => {}, fetchFn: fetchFn as never });
    expect(outcome).toBe('done');
    expect(runTool.mock.calls.length).toBeLessThanOrEqual(8);
    expect(runTool.mock.calls.filter((c) => (c[1] as any).query === 'same')).toHaveLength(1);
  });

  it('truncates huge tool results before feeding them back', async () => {
    const bodies: any[] = [];
    const fetchFn = vi.fn(async (_url: string, init: any) => {
      bodies.push(JSON.parse(init.body));
      return bodies.length === 1
        ? jsonRes({ candidates: [{ content: { parts: [{ functionCall: { name: 'search_company_records', args: { module: 'estimates' } } }] } }] })
        : jsonRes({ candidates: [{ content: { parts: [{ text: 'Ok.' }] } }] });
    });
    const runTool = vi.fn(async () => ({ content: 'x'.repeat(50_000), isError: false }));
    await streamGeminiTools({ ...base, tools: assistantTools('owner'), runTool, send: () => {}, fetchFn: fetchFn as never });
    expect(JSON.stringify(bodies[1].contents).length).toBeLessThan(20_000);
    expect(JSON.stringify(bodies[1].contents)).toContain('truncated');
  });

  it('safety-blocked Gemini answer is fallback-safe failed, no text sent', async () => {
    const fetchFn = vi.fn(async () => jsonRes({ candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }] }));
    const events: any[] = [];
    const outcome = await streamGeminiTools({ ...base, tools: assistantTools('owner'), runTool: async () => ({ content: '{}', isError: false }), send: (e) => events.push(e), fetchFn: fetchFn as never });
    expect(outcome).toBe('failed');
    expect(events.filter((e) => e.type === 'text')).toEqual([]);
  });

  it('labels a length-truncated Groq answer as cut off', async () => {
    const fetchFn = vi.fn(async () => jsonRes({ choices: [{ finish_reason: 'length', message: { content: 'Partial answer' } }] }));
    const events: any[] = [];
    const outcome = await streamGroqTools({ ...base, tools: assistantTools('owner'), runTool: async () => ({ content: '{}', isError: false }), send: (e) => events.push(e), fetchFn: fetchFn as never });
    expect(outcome).toBe('done');
    expect(events.find((e) => e.type === 'text').text).toContain('cut off');
  });

  it('expired deadline fails without calling the provider', async () => {
    const fetchFn = vi.fn(async () => jsonRes({}));
    const outcome = await streamGroqTools({ ...base, tools: assistantTools('owner'), runTool: async () => ({ content: '{}', isError: false }), send: () => {}, fetchFn: fetchFn as never, deadlineMs: 0 });
    expect(outcome).toBe('failed');
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
