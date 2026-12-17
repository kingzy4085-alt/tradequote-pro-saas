'use client';

import { useEffect } from 'react';
import { firstTouch, noteAttribution, readAttribution } from '@/lib/attribution';
import { track } from '@/lib/track';

/** Notes the first page and campaign tags of a visit in the visitor's own browser, and counts the visit. Shows nothing. */
export default function CaptureAttribution() {
  useEffect(() => {
    const { search, pathname, host } = window.location;
    noteAttribution(firstTouch(readAttribution(), { search, pathname, host, referrer: document.referrer, now: new Date().toISOString() }));
    track('landing_viewed');
  }, []);
  return null;
}
