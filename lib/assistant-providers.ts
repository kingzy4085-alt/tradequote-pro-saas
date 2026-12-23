// Provider tool loops for the assistant: Gemini primary, Groq backup.
// Tools come from assistantTools(role) (role-gated) and run through runAssistantTool,
// which re-checks rank, so a model asking for a tool it was not offered still fails closed.

export type Send = (event: object) => void;
export type ToolRunner = (name: string, input: unknown) => Promise<{ content: string; isError: boolean }>;
export type History = { role: 'user' | 'assistant'; content: string }[];

export const MAX_TOOL_ROUNDS = 4;
/** Total tool executions per provider attempt, however many the model asks for in parallel. */
export const MAX_TOOL_CALLS = 8;
/** Tool results fed back to the model are capped so one huge record set cannot blow the token/cost budget. */
export const MAX_TOOL_RESULT_CHARS = 12_000;
/** Default wall-clock budget for one provider attempt (all rounds), not per round. */
export const PROVIDER_DEADLINE_MS = 75_000;
const TRUNCATED_NOTE = '\n\n(Answer was cut off at the length limit — ask a narrower question for the rest.)';

export function capToolResult(content: string): string {
  return content.length > MAX_TOOL_RESULT_CHARS ? `${content.slice(0, MAX_TOOL_RESULT_CHARS)}\n[tool result truncated]` : content;
}

/**
 * Shared per-attempt state: identical calls are answered from cache instead of
 * re-querying, and executions stop at MAX_TOOL_CALLS (extra calls get an error
 * result the model can read, so the provider protocol still completes).
 */
function toolGate(runTool: ToolRunner) {
  const cache = new Map<string, { content: string; isError: boolean }>();
  let executed = 0;
  return async (name: string, input: unknown) => {
    const key = `${name}:${JSON.stringify(input ?? {})}`;
    const hit = cache.get(key);
    if (hit) return hit;
    if (executed >= MAX_TOOL_CALLS) {
      return { content: 'Tool limit reached for this question. Answer with what you already have.', isError: true };
    }
    executed++;
    const raw = await runTool(name, input);
    const out = { content: capToolResult(raw.content), isError: raw.isError };
    cache.set(key, out);
    return out;
  };
}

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
  deadlineMs?: number;
}): Promise<'done' | 'failed' | 'failed-after-text' | 'rate-limited'> {
  const fetchFn = opts.fetchFn ?? fetch;
  const deadline = Date.now() + (opts.deadlineMs ?? PROVIDER_DEADLINE_MS);
  const runTool = toolGate(opts.runTool);
  const contents: { role: string; parts: GeminiPart[] }[] = opts.history.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
  let sentText = false;
  try {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const last = round === MAX_TOOL_ROUNDS;
      const remaining = deadline - Date.now();
      if (remaining <= 0) return 'failed';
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
          signal: timeoutSignal(opts.signal, Math.min(30_000, remaining)),
        }
      );
      if (!res.ok) {
        console.error('Gemini error', res.status, (await res.text().catch(() => '')).slice(0, 300));
        return res.status === 429 ? 'rate-limited' : sentText ? 'failed-after-text' : 'failed';
      }
      const data: any = await res.json();
      // Safety/recitation blocks and prompt blocks are provider failures, not
      // empty answers: return fallback-safe so the backup provider can try.
      const finish = data?.candidates?.[0]?.finishReason;
      if (data?.promptFeedback?.blockReason || finish === 'SAFETY' || finish === 'RECITATION' || finish === 'BLOCKLIST' || finish === 'PROHIBITED_CONTENT') return 'failed';
      const parts: GeminiPart[] = data?.candidates?.[0]?.content?.parts ?? [];
      const calls = parts.filter((p) => p.functionCall?.name);
      const text = parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
      if (!calls.length || last) {
        const clean = sanitizeAssistantText(text);
        if (!clean) return 'failed';
        sentText = true;
        opts.send({ type: 'text', text: finish === 'MAX_TOKENS' ? clean + TRUNCATED_NOTE : clean });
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
        const args = call.functionCall.args;
        const out = await runTool(name, args && typeof args === 'object' && !Array.isArray(args) ? args : {});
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
  deadlineMs?: number;
}): Promise<'done' | 'failed' | 'failed-after-text' | 'rate-limited'> {
  const fetchFn = opts.fetchFn ?? fetch;
  const deadline = Date.now() + (opts.deadlineMs ?? PROVIDER_DEADLINE_MS);
  const runTool = toolGate(opts.runTool);
  const messages: Record<string, any>[] = [
    { role: 'system', content: opts.systemText },
    ...opts.history.map((m) => ({ role: m.role, content: m.content })),
  ];
  let sentText = false;
  try {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const last = round === MAX_TOOL_ROUNDS;
      const remaining = deadline - Date.now();
      if (remaining <= 0) return 'failed';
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
        signal: timeoutSignal(opts.signal, Math.min(30_000, remaining)),
      });
      if (!res.ok) {
        console.error('Groq error', res.status, (await res.text().catch(() => '')).slice(0, 300));
        return res.status === 429 ? 'rate-limited' : sentText ? 'failed-after-text' : 'failed';
      }
      const data: any = await res.json();
      const finish = data?.choices?.[0]?.finish_reason;
      if (finish === 'content_filter') return 'failed';
      const msg = data?.choices?.[0]?.message ?? {};
      const calls: any[] = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
      const text = typeof msg.content === 'string' ? msg.content : '';
      if (!calls.length || last) {
        const clean = sanitizeAssistantText(text);
        if (!clean) return 'failed';
        sentText = true;
        opts.send({ type: 'text', text: finish === 'length' ? clean + TRUNCATED_NOTE : clean });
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
        if (!args || typeof args !== 'object' || Array.isArray(args)) args = {};
        const out = await runTool(name, args);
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
