// Provider tool loops for the assistant: Gemini primary, Groq backup.
// Tools come from assistantTools(role) (role-gated) and run through runAssistantTool,
// which re-checks rank, so a model asking for a tool it was not offered still fails closed.

export type Send = (event: object) => void;
export type ToolRunner = (name: string, input: unknown) => Promise<{ content: string; isError: boolean }>;
export type History = { role: 'user' | 'assistant'; content: string }[];

export const MAX_TOOL_ROUNDS = 4;

const STATUS: Record<string, string> = {
  search_company_records: 'Searching your records…',
  lookup_costs: 'Looking up costs…',
  labour_rates: 'Checking labour rates…',
  run_calculator: 'Running the calculator…',
};
export const toolStatus = (name: string) => STATUS[name] ?? 'Working…';

/** assistantTools() shape -> Gemini functionDeclarations. */
export function geminiTools(tools: Record<string, unknown>[]) {
  return [
    {
      functionDeclarations: tools.map((t) => ({
        name: t.name,
        description: t.description,
        parametersJsonSchema: cleanSchema(t.input_schema),
      })),
    },
  ];
}

/** assistantTools() shape -> Groq/OpenAI tools. */
function cleanSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(cleanSchema);
  if (!schema || typeof schema !== 'object') return schema;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema as Record<string, unknown>)) {
    if (k === 'additionalProperties' || k === 'eager_input_streaming') continue;
    out[k] = cleanSchema(v);
  }
  return out;
}

export function groqTools(tools: Record<string, unknown>[]) {
  return tools.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: cleanSchema(t.input_schema) },
  }));
}

/** Strip model narration about internal tools/instructions before it reaches the user. */
export function sanitizeAssistantText(text: string): string {
  return text
    .split('\n')
    .filter((line) => !/\b(search_company_records|lookup_costs|labour_rates|run_calculator|functionCall|tool[_ ]?call|system prompt|internal instruction)\b/i.test(line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function timeoutSignal(parent: AbortSignal, ms = 30_000): AbortSignal {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(new Error('provider timeout')), ms);
  parent.addEventListener('abort', () => { clearTimeout(t); ctl.abort(parent.reason); }, { once: true });
  ctl.signal.addEventListener('abort', () => clearTimeout(t), { once: true });
  return ctl.signal;
}

function toolResponse(content: string, isError: boolean): Record<string, unknown> {
  try {
    const parsed = JSON.parse(content);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return isError ? { error: parsed } : parsed;
    return { result: parsed };
  } catch {
    return isError ? { error: content } : { result: content };
  }
}

type GeminiPart = Record<string, any>;

/**
 * Gemini with function calling. Non-streaming per round (tool rounds cannot stream
 * usefully); final text is sent as one event. Returns 'done' | 'failed' | 'failed-after-text'.
 */
export async function streamGeminiTools(opts: {
  key: string;
  model: string;
  systemText: string;
  history: History;
  tools: Record<string, unknown>[];
  runTool: ToolRunner;
  signal: AbortSignal;
  send: Send;
  fetchFn?: typeof fetch;
}): Promise<'done' | 'failed' | 'failed-after-text' | 'rate-limited'> {
  const fetchFn = opts.fetchFn ?? fetch;
  const contents: { role: string; parts: GeminiPart[] }[] = opts.history.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
  let sentText = false;
  try {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const last = round === MAX_TOOL_ROUNDS;
      const res = await fetchFn(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(opts.model)}:generateContent`,
        {
          method: 'POST',
          headers: { 'x-goog-api-key': opts.key, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: opts.systemText }] },
            contents,
            tools: geminiTools(opts.tools),
            ...(last ? { toolConfig: { functionCallingConfig: { mode: 'NONE' } } } : {}),
            generationConfig: { maxOutputTokens: 4096, temperature: 0.3 },
          }),
          signal: timeoutSignal(opts.signal),
        }
      );
      if (!res.ok) {
        console.error('Gemini error', res.status, (await res.text().catch(() => '')).slice(0, 300));
        return res.status === 429 ? 'rate-limited' : sentText ? 'failed-after-text' : 'failed';
      }
      const data: any = await res.json();
      const parts: GeminiPart[] = data?.candidates?.[0]?.content?.parts ?? [];
      const calls = parts.filter((p) => p.functionCall?.name);
      const text = parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
      if (!calls.length || last) {
        const clean = sanitizeAssistantText(text);
        if (!clean) return 'failed';
        sentText = true;
        opts.send({ type: 'text', text: clean });
        opts.send({ type: 'done' });
        return 'done';
      }
      // Never stream pre-tool narration: it leaks internal instructions and
      // blocks clean fallback to the backup provider if a later round fails.
      contents.push({ role: 'model', parts });
      const responses: GeminiPart[] = [];
      for (const call of calls) {
        const name = String(call.functionCall.name);
        opts.send({ type: 'status', text: toolStatus(name) });
        const out = await opts.runTool(name, call.functionCall.args ?? {});
        responses.push({ functionResponse: { name, response: toolResponse(out.content, out.isError) } });
      }
      contents.push({ role: 'user', parts: responses });
    }
    return 'failed';
  } catch (err) {
    if (opts.signal.aborted) return 'failed-after-text';
    console.error('Gemini tool loop failed', err);
    return sentText ? 'failed-after-text' : 'failed';
  }
}

/** Groq (OpenAI-compatible) with tool calling. Same outcome contract as Gemini. */
export async function streamGroqTools(opts: {
  key: string;
  model: string;
  systemText: string;
  history: History;
  tools: Record<string, unknown>[];
  runTool: ToolRunner;
  signal: AbortSignal;
  send: Send;
  fetchFn?: typeof fetch;
}): Promise<'done' | 'failed' | 'failed-after-text' | 'rate-limited'> {
  const fetchFn = opts.fetchFn ?? fetch;
  const messages: Record<string, any>[] = [
    { role: 'system', content: opts.systemText },
    ...opts.history.map((m) => ({ role: m.role, content: m.content })),
  ];
  let sentText = false;
  try {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const last = round === MAX_TOOL_ROUNDS;
      const res = await fetchFn('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${opts.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: opts.model,
          max_completion_tokens: 2048,
          reasoning_effort: 'low',
          messages,
          tools: groqTools(opts.tools),
          tool_choice: last ? 'none' : 'auto',
        }),
        signal: timeoutSignal(opts.signal),
      });
      if (!res.ok) {
        console.error('Groq error', res.status, (await res.text().catch(() => '')).slice(0, 300));
        return res.status === 429 ? 'rate-limited' : sentText ? 'failed-after-text' : 'failed';
      }
      const data: any = await res.json();
      const msg = data?.choices?.[0]?.message ?? {};
      const calls: any[] = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
      const text = typeof msg.content === 'string' ? msg.content : '';
      if (!calls.length || last) {
        const clean = sanitizeAssistantText(text);
        if (!clean) return 'failed';
        sentText = true;
        opts.send({ type: 'text', text: clean });
        opts.send({ type: 'done' });
        return 'done';
      }
      messages.push({ role: 'assistant', content: null, tool_calls: calls });
      for (const call of calls) {
        const name = String(call.function?.name ?? '');
        opts.send({ type: 'status', text: toolStatus(name) });
        let args: unknown = {};
        try {
          args = JSON.parse(call.function?.arguments || '{}');
        } catch {
          args = {};
        }
        const out = await opts.runTool(name, args);
        messages.push({ role: 'tool', tool_call_id: call.id, content: out.content });
      }
    }
    return 'failed';
  } catch (err) {
    if (opts.signal.aborted) return 'failed-after-text';
    console.error('Groq tool loop failed', err);
    return sentText ? 'failed-after-text' : 'failed';
  }
}
