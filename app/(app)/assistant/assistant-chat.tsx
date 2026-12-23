'use client';

import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Textarea } from '@/components/ui';
import { Markdown } from '@/components/markdown';

interface Source {
  url: string;
  title: string;
}
interface Message {
  role: 'user' | 'assistant';
  content: string;
  sources?: Source[];
}

const STORAGE_KEY = 'tq-assistant-history';
const FAILED = 'I could not answer that one — please ask again.';

/** Stored history is untrusted shape: keep only well-formed turns, https sources. */
function restoreHistory(raw: string): Message[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  const out: Message[] = [];
  for (const m of parsed) {
    if (!m || typeof m !== 'object') continue;
    const { role, content, sources } = m as Record<string, unknown>;
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string' || !content.trim()) continue;
    const cleanSources = Array.isArray(sources)
      ? sources.filter((x): x is Source => !!x && typeof x === 'object' && typeof (x as Source).url === 'string' && (x as Source).url.startsWith('https://') && typeof (x as Source).title === 'string')
      : undefined;
    out.push({ role, content: content.slice(0, 24_000), ...(cleanSources?.length ? { sources: cleanSources } : {}) });
  }
  return out.slice(-40);
}

/**
 * Payload the API accepts: at most 40 turns, starting and ending with the new
 * user question, no failed placeholders, long answers truncated. Slicing raw
 * history could start on an assistant turn (400) or carry an over-long answer.
 */
function requestHistory(history: Message[]): { role: 'user' | 'assistant'; content: string }[] {
  const turns = history
    .filter((m) => m.content.trim() && m.content !== FAILED)
    .map(({ role, content }) => ({ role, content: content.slice(0, 8_000) }));
  const trimmed = turns.slice(-40);
  while (trimmed.length > 1 && trimmed[0].role !== 'user') trimmed.shift();
  return trimmed;
}

export default function AssistantChat({ province }: { province: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [usage, setUsage] = useState<{ used: number; limit: number } | null>(null);
  const [copied, setCopied] = useState(-1);
  const abortRef = useRef<AbortController | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const suggestions = [
    'What size copper for a 60 A subpanel 40 m away?',
    'Price a 200 A service upgrade in Calgary',
    'Draft the lines for 12 pot lights in a finished basement',
    'Burdened cost and charge-out rate for a journeyperson electrician in Ontario',
    `What's the minimum working clearance in front of a 600 V MCC under the CEC as adopted in ${province}?`,
    'Which of our estimates are still in draft?',
  ];

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) setMessages(restoreHistory(saved));
    } catch {} finally { setHydrated(true); }
  }, []);

  useEffect(() => {
    // Don't overwrite saved history with the initial empty state on mount.
    // (A ref flipped in the load effect still let this effect run with []
    // in the same commit and wipe sessionStorage — history vanished.)
    if (hydrated) {
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-40)));
      } catch {}
    }
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, status, hydrated]);

  async function ask(text: string, retry = false) {
    const question = text.trim();
    if (!question || busy) return;
    setError('');
    setInput('');
    // Retry re-asks the last question in place instead of stacking a duplicate
    // user turn and a failed placeholder into the history sent to the model.
    const base = retry ? messages.filter((m, i) => !(i === messages.length - 1 && m.role === 'assistant') && !(i === messages.length - 2 && m.role === 'user' && m.content === question)) : messages;
    const history: Message[] = [...base, { role: 'user', content: question }];
    setMessages([...history, { role: 'assistant', content: '' }]);
    setBusy(true);
    setStatus('Thinking…');

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Only send text, and drop any empty assistant turn from a failed earlier answer
        body: JSON.stringify({ messages: requestHistory(history) }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error ?? 'The assistant could not answer.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      const handleLine = (line: string) => {
        if (!line.trim()) return;
        let event: any;
        try { event = JSON.parse(line); } catch { return; } // one bad line must not lose the answer
        if (event.type === 'text' && typeof event.text === 'string') {
          setStatus('');
          setMessages((m) => {
            const copy = [...m];
            copy[copy.length - 1] = { ...copy[copy.length - 1], content: copy[copy.length - 1].content + event.text };
            return copy;
          });
        } else if (event.type === 'status' && typeof event.text === 'string') {
          setStatus(event.text);
        } else if (event.type === 'usage' && typeof event.used === 'number' && typeof event.limit === 'number') {
          setUsage({ used: event.used, limit: event.limit });
        } else if (event.type === 'sources' && Array.isArray(event.items)) {
          const items = event.items.filter((x: any) => x && typeof x.url === 'string' && x.url.startsWith('https://'));
          setMessages((m) => {
            const copy = [...m];
            copy[copy.length - 1] = { ...copy[copy.length - 1], sources: items };
            return copy;
          });
        } else if (event.type === 'error' && typeof event.text === 'string') {
          setError(event.text);
        }
      };
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) handleLine(line);
      }
      handleLine(buffer); // final line may arrive without a trailing newline
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setError(err instanceof TypeError ? 'Network error — check your connection and try again.' : err instanceof Error ? err.message : 'The assistant could not answer.');
      }
    } finally {
      setBusy(false);
      setStatus('');
      abortRef.current = null;
      setMessages((m) => (m.length && m[m.length - 1].role === 'assistant' && !m[m.length - 1].content.trim() ? [...m.slice(0, -1), { role: 'assistant' as const, content: FAILED }] : m));
    }
  }

  return (
    <div className="flex flex-col min-h-[calc(100vh-8rem)]">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">AI Assistant</h1>
          <p className="text-slate-400 mt-1">Canadian code, estimating, field and office questions — and your own records.</p>
          <p className="text-slate-500 text-sm mt-1">
            Questions may be sent to Google Gemini, or Groq as backup, with lookups from your own records. Records, pricing and calculator questions are
            answered in the app. See <a href="/legal/privacy" className="underline underline-offset-4 hover:text-amber-300">privacy information</a>.
          </p>
        </div>
        {messages.length > 0 && (
          <Button variant="secondary" disabled={busy} onClick={() => setMessages([])}>
            New Conversation
          </Button>
        )}
      </div>

      <div className="flex-1 space-y-6" role="log" aria-label="Assistant conversation" aria-live="polite">
        {messages.length === 0 && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Try asking</p>
            <div className="grid gap-3 md:grid-cols-2">
              {suggestions.map((s) => (
                <button key={s} type="button" onClick={() => ask(s)} className="min-h-[48px] lg:min-h-0 text-left bg-slate-950 border border-slate-800 hover:border-amber-500/50 hover:bg-amber-500/10 rounded-xl p-4 text-sm text-slate-300 hover:text-amber-400 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} className="flex justify-end">
              <div className="max-w-[85%] bg-amber-500 text-slate-950 rounded-2xl rounded-br-md px-4 py-3 whitespace-pre-wrap">{m.content}</div>
            </div>
          ) : (
            <div key={i} className="max-w-[95%] bg-slate-900 border border-slate-800 rounded-2xl rounded-bl-md px-5 py-4">
              {m.content ? <Markdown text={m.content} /> : <p className="text-slate-400 text-sm">{status || 'Thinking…'}</p>}
              {m.content && m.content !== FAILED && (
                <button type="button" className="mt-2 text-xs text-slate-500 hover:text-amber-300 underline underline-offset-4" onClick={() => { navigator.clipboard?.writeText(m.content).then(() => setCopied(i)).catch(() => {}); }}>
                  {copied === i ? 'Copied' : 'Copy answer'}
                </button>
              )}
              {busy && i === messages.length - 1 && m.content && status && <p className="text-slate-400 text-sm mt-2">{status}</p>}
              {m.sources && m.sources.length > 0 && (
                <div className="mt-4 pt-3 border-t border-slate-800">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Sources</p>
                  <ol className="space-y-1 text-sm list-decimal pl-5">
                    {m.sources.map((s) => (
                      <li key={s.url}>
                        <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-amber-400 hover:underline break-words">
                          {s.title}
                        </a>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )
        )}
        {error && (
          <div role="alert" className="flex flex-wrap items-center gap-3">
            <Alert>{error}</Alert>
            {!busy && [...messages].reverse().find((m) => m.role === 'user') && (
              <Button variant="secondary" onClick={() => ask([...messages].reverse().find((m) => m.role === 'user')!.content, true)}>
                Try again
              </Button>
            )}
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        className="sticky bottom-0 mt-6 bg-slate-950 pt-3 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
      >
        <div className="flex gap-3 items-end">
          <Textarea
            aria-label="Ask a question"
            aria-describedby="assistant-disclaimer"
            rows={2}
            value={input}
            maxLength={8000}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                ask(input);
              }
            }}
            placeholder="Ask about code, an estimate, a field problem, or your records…"
            className="flex-1"
          />
          {busy ? (
            <Button size="lg" variant="secondary" aria-label="Stop the assistant answering" onClick={() => abortRef.current?.abort()}>
              Stop
            </Button>
          ) : (
            <Button type="submit" size="lg" disabled={!input.trim()}>
              Ask
            </Button>
          )}
        </div>
        {usage && usage.limit > 0 && (
          <p className="text-[11px] text-slate-500 mt-2">Assistant questions today: {usage.used} of {usage.limit}. Records, pricing and calculator questions answered in the app do not use this allowance.</p>
        )}
        {input.length > 7000 && <p className="text-[11px] text-slate-500 mt-2">{input.length} / 8000 characters</p>}
        <p id="assistant-disclaimer" className="text-[11px] text-slate-500 mt-2">
          General information, not engineering or legal advice. Confirm code requirements with your authority having jurisdiction, and prices with your supplier.
        </p>
      </form>
    </div>
  );
}
