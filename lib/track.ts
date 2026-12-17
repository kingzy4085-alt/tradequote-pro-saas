'use client';

// Tells /api/events that a public page or calculator was used. No cookie, no name, no address: just a random
// number that lasts as long as the tab. Browsers that ask not to be tracked are left out.
import { useCallback, useEffect, useRef } from 'react';
import { readAttribution } from './attribution';

type BrowserEvent = 'landing_viewed' | 'calculator_started' | 'calculator_completed' | 'demo_completed';
const KEY = 'sip-visit';

export function track(type: BrowserEvent, about: { tool?: string; trade?: string; province?: string } = {}): void {
  try {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (nav.globalPrivacyControl || nav.doNotTrack === '1') return;
    const said = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') ?? { visit: crypto.randomUUID(), sent: [] };
    const once = `${type}:${about.tool ?? ''}`;
    if (said.sent.includes(once)) return;
    said.sent.push(once);
    sessionStorage.setItem(KEY, JSON.stringify(said));
    const { utm_source, utm_medium, utm_campaign, landing, referrer, trade, province } = readAttribution();
    void fetch('/api/events', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, visit: said.visit, tool: about.tool, trade: about.trade ?? trade, province: about.province ?? province, attribution: { utm_source, utm_medium, utm_campaign, landing, referrer } }),
    }).catch(() => {});
  } catch {
    // storage is off, or an old browser: the page works the same
  }
}

const SETTLE_MS = 10_000;

/** Call the result whenever a calculator is changed. Started is the first change. Completed is ten seconds spent with a changed answer. */
export function useTrackUse(tool: string, about: { trade?: string; province?: string } = {}): () => void {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ tool, ...about });
  useEffect(() => {
    latest.current = { tool, ...about };
  });
  useEffect(() => () => clearTimeout(timer.current), []);
  return useCallback(() => {
    track('calculator_started', latest.current);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => track('calculator_completed', latest.current), SETTLE_MS);
  }, []);
}
