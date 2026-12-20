// Provider plumbing for the assistant: Gemini (primary) and Groq (backup), both with the
// app tools from lib/assistant.ts actually connected. Pure of Next/Supabase so tests can
// drive the whole tool loop with a fake fetch. The route owns auth, limits and env keys.
export interface AssistantToolDef {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export type ToolRunner = (name: string, input: unknown) => Promise<{ content: string; isError: boolean }>;
export type SendEvent = (event: object) => void;
export type ProviderOutcome = 'done' | 'failed' | 'failed-after-text';

const MAX_TOOL_ROUNDS = 4;
const MAX_TOOL_CALLS = 8;

const TOOL_STATUS: Record<string, string> = {
  search_company_records: 'Looking through your records…',
  lookup_costs: 'Checking prices…',
  labour_rates: 'Checking labour rates…',
  run_calculator: 'Running the calculator…',
};
export const toolStatus = (name: string) => TOOL_STATUS[name] ?? 'Looking that up…';

/** Gemini's Schema dialect: uppercase types, no additionalProperties. */
export function geminiSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(geminiSchema);
  if (!schema || typeof schema !== 'object') return schema;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema as Record<string, unknown>)) {
    if (key === 'additionalProperties') continue;
    if (key === 'type' && typeof value === 'string') out[key] = value.toUpperCase();
    else out[key] = geminiSchema(value);
  }
  return out;
}

export function geminiTools(tools: AssistantToolDef[]): object[] {
  if (!tools.length) return [{ google_search: {} }];
  return [
    {
      functionDeclarations: tools.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: geminiSchema(t.input_schema),
      })),
    },
    { google_search: {} },
  ];
}

export function groqTools(tools: AssistantToolDef[]): object[] {
  return tools.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.input_schema },
  }));
}

type FetchFn = typeof fetch;

async function* sseLines(res: Response): AsyncGenerator<string> {
  const reader = res.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    yield* lines;
  }
  if (buffer.trim()) yield buffer;
}

const toolResultValue = (content: string): unknown => {
  try {
    return JSON.parse(content);
  } catch {
    return content;
  }
};

export async function streamGeminiWithTools(opts: {
  fetchFn?: FetchFn;
  apiKey: string;
  model: string;
  systemText: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  tools: AssistantToolDef[];
  runTool: ToolRunner;
  send: SendEvent;
  signal?: AbortSignal;
}): Promise<ProviderOutcome> {
  const fetchFn = opts.fetchFn ?? fetch;
  const contents: { role: string; parts: Record<string, unknown>[] }[] = opts.history.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
  const sources = new Map<string, string>();
  let sentText = false;
  let callsMade = 0;
  // Some Gemini models refuse built-in search and function calling in one request; the
  // first 400 drops search and retries, keeping the app tools either way.
  let withSearch = true;

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const lastRound = round === MAX_TOOL_ROUNDS;
    let res: Response;
    try {
      const tools = geminiTools(opts.tools).filter((t) => withSearch || !('google_search' in t));
      res = await fetchFn(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(opts.model)}:streamGenerateContent?alt=sse`,
        {
          method: 'POST',
          headers: { 'x-goog-api-key': opts.apiKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: opts.systemText }] },
            contents,
            tools,
            ...(lastRound && opts.tools.length
              ? { toolConfig: { functionCallingConfig: { mode: 'NONE' } } }
              : {}),
            generationConfig: { maxOutputTokens: 4096, temperature: 0.3 },
          }),
          signal: opts.signal,
        }
      );
    } catch (err) {
      if (opts.signal?.aborted) return 'failed-after-text';
      console.error('Gemini stream failed', err);
      return sentText ? 'failed-after-text' : 'failed';
    }
    if (!res.ok || !res.body) {
      const detail = res.body ? (await res.text().catch(() => '')).slice(0, 300) : '';
      if (res.status === 400 && withSearch && opts.tools.length && !sentText && round === 0) {
        withSearch = false;
        round--;
        continue;
      }
      console.error('Gemini error', res.status, detail);
      return sentText ? 'failed-after-text' : 'failed';
    }

    const modelParts: Record<string, unknown>[] = [];
    const calls: { name: string; args: unknown; id?: string }[] = [];
    try {
      for await (const line of sseLines(res)) {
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
          modelParts.push(p);
          if (typeof p?.text === 'string' && p.text.length > 0 && !p.thought) {
            sentText = true;
            opts.send({ type: 'text', text: p.text });
          }
          if (p?.functionCall?.name) {
            calls.push({ name: String(p.functionCall.name), args: p.functionCall.args ?? {}, id: p.functionCall.id });
          }
        }
        for (const ch of cand?.groundingMetadata?.groundingChunks ?? []) {
          if (ch?.web?.uri && !sources.has(ch.web.uri)) sources.set(ch.web.uri, ch.web.title || ch.web.uri);
        }
      }
    } catch (err) {
      if (opts.signal?.aborted) return 'failed-after-text';
      console.error('Gemini stream failed', err);
      return sentText ? 'failed-after-text' : 'failed';
    }

    if (!calls.length || lastRound) {
      if (!sentText) return 'failed';
      if (sources.size > 0) {
        const list = [...sources.entries()].slice(0, 6).map(([uri, title]) => `- [${title}](${uri})`).join('\n');
        opts.send({ type: 'text', text: `\n\nWeb sources:\n${list}` });
      }
      opts.send({ type: 'done' });
      return 'done';
    }

    contents.push({ role: 'model', parts: modelParts });
    const responseParts: Record<string, unknown>[] = [];
    for (const call of calls) {
      opts.send({ type: 'status', text: toolStatus(call.name) });
      const result =
        callsMade >= MAX_TOOL_CALLS
          ? { content: 'Tool limit reached for this answer. Answer with what you have.', isError: true }
          : await opts.runTool(call.name, call.args);
      callsMade++;
      responseParts.push({
        functionResponse: {
          name: call.name,
          ...(call.id ? { id: call.id } : {}),
          response: { result: toolResultValue(result.content), isError: result.isError },
        },
      });
    }
    contents.push({ role: 'user', parts: responseParts });
  }
  return sentText ? 'done' : 'failed';
}

export async function streamGroqWithTools(opts: {
  fetchFn?: FetchFn;
  apiKey: string;
  model: string;
  messages: { role: string; content?: string; tool_calls?: unknown; tool_call_id?: string }[];
  tools: AssistantToolDef[];
  runTool: ToolRunner;
  send: SendEvent;
  signal?: AbortSignal;
}): Promise<ProviderOutcome> {
  const fetchFn = opts.fetchFn ?? fetch;
  const messages = [...opts.messages];
  let sentText = false;
  let callsMade = 0;

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const lastRound = round === MAX_TOOL_ROUNDS;
    let res: Response;
    try {
      res = await fetchFn('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${opts.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: opts.model,
          stream: true,
          max_completion_tokens: 2048,
          messages,
          ...(opts.tools.length
            ? { tools: groqTools(opts.tools), tool_choice: lastRound ? 'none' : 'auto' }
            : {}),
        }),
        signal: opts.signal,
      });
    } catch (err) {
      if (opts.signal?.aborted) return 'failed-after-text';
      console.error('Groq stream failed', err);
      return sentText ? 'failed-after-text' : 'failed';
    }
    if (!res.ok || !res.body) {
      console.error('Groq error', res.status, res.body ? (await res.text().catch(() => '')).slice(0, 300) : '');
      return sentText ? 'failed-after-text' : 'failed';
    }

    let content = '';
    const toolCalls = new Map<number, { id: string; name: string; args: string }>();
    try {
      for await (const line of sseLines(res)) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === '[DONE]') continue;
        let parsed: any;
        try {
          parsed = JSON.parse(payload);
        } catch {
          continue;
        }
        if (typeof parsed?.error?.message === 'string' && parsed.error.message) {
          console.error('Groq error', parsed.error.message);
          return sentText ? 'failed-after-text' : 'failed';
        }
        const delta = parsed?.choices?.[0]?.delta;
        const text = delta?.content ?? delta?.reasoning ?? delta?.reasoning_content;
        if (typeof text === 'string' && text.length > 0) {
          content += text;
          sentText = true;
          opts.send({ type: 'text', text });
        }
        for (const tc of delta?.tool_calls ?? []) {
          const index = typeof tc?.index === 'number' ? tc.index : toolCalls.size;
          const entry = toolCalls.get(index) ?? { id: '', name: '', args: '' };
          if (tc?.id) entry.id = String(tc.id);
          if (tc?.function?.name) entry.name += String(tc.function.name);
          if (tc?.function?.arguments) entry.args += String(tc.function.arguments);
          toolCalls.set(index, entry);
        }
      }
    } catch (err) {
      if (opts.signal?.aborted) return 'failed-after-text';
      console.error('Groq stream failed', err);
      return sentText ? 'failed-after-text' : 'failed';
    }

    const calls = [...toolCalls.values()].filter((c) => c.name);
    if (!calls.length || lastRound) {
      if (!sentText) return 'failed';
      opts.send({ type: 'done' });
      return 'done';
    }

    messages.push({
      role: 'assistant',
      content: content || undefined,
      tool_calls: calls.map((c, i) => ({
        id: c.id || `call_${round}_${i}`,
        type: 'function',
        function: { name: c.name, arguments: c.args || '{}' },
      })),
    });
    for (const [i, call] of calls.entries()) {
      opts.send({ type: 'status', text: toolStatus(call.name) });
      let args: unknown = {};
      try {
        args = JSON.parse(call.args || '{}');
      } catch {
        args = {};
      }
      const result =
        callsMade >= MAX_TOOL_CALLS
          ? { content: 'Tool limit reached for this answer. Answer with what you have.', isError: true }
          : await opts.runTool(call.name, args);
      callsMade++;
      messages.push({ role: 'tool', tool_call_id: call.id || `call_${round}_${i}`, content: result.content });
    }
  }
  return sentText ? 'done' : 'failed';
}
