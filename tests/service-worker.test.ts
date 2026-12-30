// The service worker is plain JavaScript served from public/, so neither the type check nor the build notices a syntax error in it.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

type Handler = (event: unknown) => void;

function load(fetchMock: () => Promise<Response>) {
  const handlers: Record<string, Handler> = {};
  const self = { addEventListener: (name: string, fn: Handler) => { handlers[name] = fn; }, skipWaiting: vi.fn(), clients: { claim: vi.fn() } };
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, fetch: fetchMock, Response });
  return handlers;
}

describe('service worker', () => {
  it('shows the offline notice when a page cannot be reached', async () => {
    const respondWith = vi.fn();
    load(async () => { throw new TypeError('Failed to fetch'); }).fetch({ request: { mode: 'navigate' }, respondWith });
    const page: Response = await respondWith.mock.calls[0][0];
    expect(page.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(await page.text()).toContain("You're offline");
  });

  it('passes pages through when online, and leaves every other request alone', async () => {
    const live = new Response('live');
    const handlers = load(async () => live);
    const respondWith = vi.fn();
    handlers.fetch({ request: { mode: 'cors' }, respondWith });
    expect(respondWith).not.toHaveBeenCalled();
    handlers.fetch({ request: { mode: 'navigate' }, respondWith });
    expect(await respondWith.mock.calls[0][0]).toBe(live);
  });
});
