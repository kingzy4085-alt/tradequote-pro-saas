'use client';

// Tells /api/events that a public page or calculator was used. No cookie, no name, no address: just a random
// number that lasts as long as the tab. Browsers that ask not to be tracked are left out, and so is Kyle's
// own traffic: an automated browser (webdriver) never counts, and visiting any page once with ?sip_self=1
// marks that browser as self-traffic for good (?sip_self=0 clears it). See docs/funnel-scoreboard.md.
import { useCallback, useEffect, useRef } from 'react';
import { lastTouch, noteAttribution, readAttribution } from './attribution';

type BrowserEvent = 'landing_viewed' | 'calculator_started' | 'calculator_completed' | 'demo_completed' | 'trial_cta_click' | 'signup_started' | 'signup_submitted';
const KEY = 'sip-visit';
const SELF_KEY = 'sip-self';

/** True when this browser is Kyle/proof traffic and must not be counted. Handles the ?sip_self switch. */
function isSelf(): boolean {
  try {
    const flag = new URLSearchParams(window.location.search).get('sip_self');
    if (flag === '1') window.localStorage.setItem(SELF_KEY, '1');
    if (flag === '0') window.localStorage.removeItem(SELF_KEY);
    return window.localStorage.getItem(SELF_KEY) === '1';
  } catch {
    return false;
  }
}

export function track(type: BrowserEvent, about: { tool?: string; trade?: string; province?: string } = {}): void {
  try {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (nav.globalPrivacyControl || nav.doNotTrack === '1' || nav.webdriver) return;
    if (isSelf()) return;
    // Record the last tagged arrival before sending, so this event carries both touches.
    // An untagged page returns {} and leaves the last campaign standing.
    const last = lastTouch({ search: window.location.search, pathname: window.location.pathname, now: new Date().toISOString() });
    if (Object.keys(last).length) noteAttribution(last);
    const said = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') ?? { visit: crypto.randomUUID(), sent: [] };
    const once = `${type}:${about.tool ?? ''}`;
    if (said.sent.includes(once)) return;
    said.sent.push(once);
    sessionStorage.setItem(KEY, JSON.stringify(said));
    const a = readAttribution();
    void fetch('/api/events', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type,
        visit: said.visit,
        tool: about.tool,
        trade: about.trade ?? a.trade,
        province: about.province ?? a.province,
        // Campaign tags and paths only. The saved quote and any address never ride along.
        attribution: {
          utm_source: a.utm_source,
          utm_medium: a.utm_medium,
          utm_campaign: a.utm_campaign,
          utm_content: a.utm_content,
          first_tagged_at: a.first_tagged_at,
          last_utm_source: a.last_utm_source,
          last_utm_medium: a.last_utm_medium,
          last_utm_campaign: a.last_utm_campaign,
          last_utm_content: a.last_utm_content,
          landing: a.landing,
          referrer: a.referrer,
        },
      }),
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
