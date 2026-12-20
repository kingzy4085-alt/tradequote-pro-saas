'use client';

import { useEffect } from 'react';

export default function RegisterServiceWorker() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV !== 'production') {
      // A worker left over from a production visit would serve its offline
      // page over the dev server, so take it out instead of registering one.
      navigator.serviceWorker.getRegistrations()
        .then((registrations) => Promise.all(registrations.map((r) => r.unregister())))
        .catch(() => {});
      return;
    }
    // updateViaCache 'none' so a new worker is never held back by the HTTP
    // cache; the worker itself caches nothing and data stays network-only.
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch((err) => {
      console.error('Service worker registration failed', err);
    });
  }, []);

  return null;
}
